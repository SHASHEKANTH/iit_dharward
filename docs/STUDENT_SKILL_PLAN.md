# Student skill intelligence: audit and plan

Written 20 Dec 2026, before any code for this specification. Status: **for review**.

## Where things stand

**Live database (`hi-skill-dev`).**
- Migrations 1–13 are applied.
- Migrations 14–16 exist only as files and are not applied: recruiter password setup, recruiter Google and real assessment evidence. They were written outside this session.
- Data: 1 student account, no admin, 44 skills, no companies, jobs, questions or assessments. No student has claimed a skill or set a target role.

**This machine.**
- Ollama: not installed (nothing on port 11434). No AI generation or AI grading can run.
- Tesseract: not installed. No OCR for scanned PDFs.
- Docker: not installed. No safe sandbox for running student code.
- `SUPABASE_SECRET_KEY` in `backend/.env`: empty. The background worker can't run, so nothing queued gets processed.
- Python libraries: PyMuPDF and ReportLab are installed. python-docx and python-pptx are not.

**Tests today.** 86 backend tests and 29 frontend tests pass. They use stand-ins for Supabase and Ollama. They don't prove that real Ollama, OCR or Supabase calls work.

## Feature audit

| Area | What exists | Status |
|---|---|---|
| Accounts and sign-in (all roles) | Student, recruiter and admin sign-in, admin authenticator codes | Complete and tested |
| Skill catalogue | 44 skills with categories, aliases and prerequisites | Complete and tested |
| Student skill claims | Claim a skill with a 0–4 level, years of experience and a note | Complete and tested |
| Target role | A free-text `target_role` field on the profile, used by nothing | UI only |
| Role catalogue (roles and the skills each role needs) | None. Jobs have required skills, but there are no career roles | Not implemented |
| Degree, branch, education level, career interests | One free-text "education" field | Partially implemented |
| Resume upload | Students can upload resume and certificate files; they're stored, not read | Partially implemented |
| Project evidence | Upload projects or a GitHub link; text extraction, AI findings and evidence labels | Complete, but needs Ollama and the worker to run for real |
| Question bank and exams | Questions, answer keys, translations, sections, graded and practice attempts, server-side timer, autosave, resume, expiry, retake rule. Migrations 12–13 | Complete and tested in the database |
| Question types | Single choice, multiple choice, true/false, numeric, short answer (exact match), predict the output | Partially implemented (no long answer, programming, case or scenario questions) |
| Student exam screen | Start, save, refresh, resume, submit, review | Complete; not yet tried signed in against the live database |
| Study material upload | **Admins only**, in migration 16 (not applied): PDF, TXT, MD up to 5 MiB, text stored as passages with locations | Partially implemented; not available to students |
| AI question generation | Admin picks a passage and Ollama drafts 4–12 questions with quotes from the source; admin publishes | Partially implemented (admin only, needs migration 16 and Ollama) |
| OCR for scanned documents | Code path exists in `extract.py`; Tesseract isn't installed | Backend ready, tool missing |
| Word and PowerPoint files | None | Not implemented |
| Student-built tests (pick topics, types, count, duration) | `create_practice`: pick skills, count and minutes from the approved bank | Partially implemented (no topics, materials or difficulty) |
| Grading | Exact grading in the database against reviewed keys. No partial marks, no rubric marking, no AI grading | Partially implemented |
| Programming questions | None. No sandbox | Not implemented (Docker needed) |
| Skill gap analysis | `analyze()` compares the latest graded levels with one job's requirements | Partially implemented (against a job, not a career role; no dashboard) |
| Learning roadmap and progress tasks | None | Not implemented |
| PDF skill report | Basic results report with job gap (`report.py`, about 90 lines). No charts, roadmap or history; Latin script only | Partially implemented |
| Job matching | Job pages show required skills; "met minimum" counts in the report | Partially implemented |
| Saved jobs | None | Not implemented |
| Applications | Apply, choose shared projects, track stages, withdraw | Complete and tested |
| Live job market (Adzuna) | Added in this session; waiting for keys | Backend and UI done, needs keys |
| Kannada and Hindi | Question translations in the database; no interface translation | Partially implemented (no language switcher) |
| Student dashboard | Overview with charts, profile, skills, projects, applications, assessments, job market | Partially implemented (no gap, roadmap, materials or reports pages) |

Nothing was found **broken**. The parts that don't work yet are blocked by missing tools or unapplied migrations, not by bugs found so far.

## Decisions I need from you

These conflict with decisions you made earlier, or carry fairness risk. I won't guess.

1. **Proficiency scale.** This spec asks for Not assessed / Insufficient evidence / Beginner / Developing / Intermediate / Advanced. HI Skill already uses 0–4 (None, Beginner, Working, Strong, Advanced) plus the labels Claimed / Evidence-supported / Assessed / Insufficient evidence, which you approved on 20 Dec.
   - My proposal: keep the stored 0–4 scale and the approved labels, and add "Not assessed" as a display state. Only the words shown on screen would change.
2. **Can a test built from a student's own notes set an official skill level?** A student could upload the answer key, or notes that are wrong.
   - My proposal: tests built from a student's own materials are **practice only**. They show marks and weak topics and feed the roadmap, but never set the "Assessed" level. Official levels come only from admin-reviewed questions, as today.
3. **AI-marked written answers.** Short and long answers marked by the model against a rubric.
   - My proposal: allow these in practice, with the rubric and the model's reasons shown. They don't count toward official levels until an admin has reviewed the marking. This follows your fairness rule: score technical reasoning, never language, length or accent.
4. **Migrations 14–16 on `hi-skill-dev`.** The new work builds on migration 16 (study materials and provenance). Migration 16 also hides all existing questions that lack a source document. There are none in the live database today, so nothing would disappear.
   - Your own docs ask for a staging copy first. Choose one: apply 14–16 to `hi-skill-dev` (it holds only 1 test student), or first create a separate staging project, which may cost money.
5. **Interface translations.** I can write Kannada and Hindi screen text. It should be checked by a fluent speaker before real students see it, and I'll mark it "needs review" in the files.

## Tools you need to install (I can't do these for you)

- **Ollama** plus a model (`qwen2.5-coder:7b` is the current default), for question generation, written-answer marking and roadmaps. Without it, those screens say AI is not connected and do nothing else.
- **Tesseract** with English, Hindi and Kannada language data, for scanned papers.
- **`SUPABASE_SECRET_KEY`** in `backend/.env`, so the background worker can process uploads.
- **Docker Desktop with WSL2**, only if you want programming questions that run code. I suggest leaving that until last.

## Plan (each phase ends with tests; I stop for your review between phases)

**Phase 1: Career roles and baseline.**
- New tables:
  - `career_roles` (name, description, admin-managed).
  - `role_skills` (role, skill, required level 1–4, importance: essential / important / useful, what the assessment checks).
  - Student profile fields: degree, branch, education level, interests, skills to develop.
- Admin screen for roles and required skills.
- Student picks a target role in the profile.
- "My skill profile" shows each required skill as Not assessed, Claimed or Assessed. Nothing is assumed from claims alone.
- A short "how levels are decided" rubric page.
- Database security tests (RLS) for all of it.

**Phase 2: Student study materials.**
- Students upload PDF, DOCX, PPTX, TXT and MD files to private storage, tagged with subject, semester, topic, course, year and type.
- A worker job extracts the text, page by page, and runs OCR when a page has no text.
- Topics are detected, and questions are pulled out of previous papers, each with its page number.
- Status shown on screen: Uploaded, Processing, Completed or Failed. Failed jobs give a reason and a Retry button.
- If Tesseract is missing, a scanned page is marked "needs OCR" and never shown as done.

**Phase 3: Question generation and student test builder.**
- Ollama drafts questions grounded in the chosen materials. Each question keeps its source document and page, and whether it's an original exam question or a new one.
- Duplicates are removed by normalised text and similarity. Answers the model isn't sure of are flagged.
- Test builder: subject, materials, topics, skills, question types, difficulty, count, any duration, marks, and whether explanations are shown.
- Generation runs as a background job, then the existing exam screen runs the test.

**Phase 4: Marking and gap analysis.**
- Partial marks.
- Rubric marking of written answers by Ollama, with reasons, reviewable and marked as AI-assessed.
- Skill gap dashboard against the target role: current level, required level, the evidence, the next action, and the materials and practice to use. Ordered by importance and size of gap, with no made-up percentages.
- History over time.

**Phase 5: Learning roadmap.**
- Built from the gaps: why each skill matters, current and required levels, concepts to learn, the student's own matching materials, and practice tests.
- Tasks the student can tick off, and a progress view that compares attempts.
- The model may phrase the steps, but which skills and in what order is decided by rules from the evidence.

**Phase 6: PDF skill report.**
- The 8 sections in your specification, with tables, charts drawn from real records, page numbers and branding.
- Marked "Preliminary" when evidence is thin, and never "job-ready" without enough coverage.
- Fonts for Kannada and Hindi names.

**Phase 7: Job matching.**
- Explained counts per job: required versus demonstrated levels, gaps, the evidence behind each, and what to improve.
- Saved jobs, connected to the existing apply flow.

**Phase 8: Languages and dashboard.**
- Language switcher (English, Kannada, Hindi) for navigation, dashboard, exam screen and report.
- New pages: Skill gap analysis, Study materials, Test generator, Roadmap and Reports.
- Final end-to-end run of the whole student journey.

**What can be shown end to end, and when.** The full journey (upload papers, generate questions, take a test, get gaps, roadmap, report, jobs) needs Ollama and Tesseract. Phases 1, 6 and 7 work without them. Phases 2–5 can be built and tested with stand-ins, but I'll only call them working after a real run with your installed tools.

## Phase 1 results (20 Dec 2026)

Decisions taken, as proposed above:
- Keep the 0–4 scale and the approved labels, and add "Not assessed" as a display state.
- Tests built from a student's own materials are practice only.
- AI-marked answers don't set levels until an admin has reviewed them.
- Kannada and Hindi text is marked "needs review".
- Migrations 14–16: still undecided, and untouched.

**Built:**
- **Migration 17, `20261220001600_career_roles.sql`.** Depends only on migrations 1–13. **Applied to hi-skill-dev on 20 Dec 2026** (with your approval). After applying: `rls_career_roles.sql` ALL PASSED (9 stages), `rls_student_evidence.sql` ALL PASSED (8 stages), and the security advisor showed no new warnings.
  - Tables `career_roles`, `role_skills` and `student_goal_skills`.
  - Skill descriptions.
  - Student profile fields: `education_level`, `interests` and `target_role_id`. Degree and branch reuse the existing `course` and `specialisation`.
  - Database rules:
    - Only admins with an authenticator code can change roles.
    - A role needs an essential skill before it can be published.
    - Students can choose only published roles.
    - The legacy `target_role` text keeps the role's name for application snapshots.
    - Every change is written to the audit log.
    - Up to 15 skills to develop per student.
  - Ten suggested roles are seeded as **drafts**, with 83 suggested requirements. An admin must review and publish them; students see nothing until then.
- **Admin** `/admin/roles`: add, edit, publish, retire and move roles back to draft; add, edit and remove required skills with level, importance and what the assessment checks.
- **Student profile:** career role picker, education level, degree, branch, interests, and "Skills you want to develop".
- **Student** `/student/skill-profile`:
  - Required skills ordered by importance and gap.
  - The graded level against the required level, with claims and project evidence shown beside it, never instead of it.
  - A count summary: met, below, not yet measured. No percentage.
  - The next step for each skill, recommended assessments, goals, other skills, and a "How levels are decided" section.

**Tests run:**
- `supabase/tests/rls_career_roles.sql`, run together with migration 17 in one rolled-back transaction on hi-skill-dev: ALL PASSED, 9 stages. Afterwards I confirmed the live database was unchanged.
- Frontend: 34 of 34 tests pass, 5 of them new. Type check and production build pass.
- Backend: 86 passed (no backend change).
- In the browser, both new pages redirect signed-out visitors to sign-in, with no console errors.

**Not verified:**
- The pages signed in. They need migration 17 applied and an account to sign in with.
- Migration 17 together with migrations 14–16.

**Known limit:** a graded result is stored only for skills the student has claimed (existing rule from migration 12). The profile asks the student to add an unclaimed required skill before taking its assessment.

## Phase 2 results (20 Dec 2026)

**Built.**
- **Migration 18, `20261220001700_study_materials.sql`.** Depends only on migrations 1–13. **Applied to hi-skill-dev on 20 Dec 2026** (with your approval). Afterwards `rls_study_materials.sql` and `rls_task_queue.sql` both passed (7 stages each). The security advisor shows one new warning, for `retry_material_processing`, which is intended: students call it, and it checks ownership itself.
  - Tables: `study_materials`, `material_extractions`, `material_chunks` and `material_questions`, plus a private `study-materials` bucket (25 MB; PDF, DOCX, PPTX, TXT and MD only).
  - Only the owner, or an admin with MFA, can read a material, its text and its questions. Recruiters never see them. Only the worker writes text, topics and questions.
  - Uploading queues a `material_extract` job. Deleting a material removes its text and questions and cancels its job.
  - `retry_material_processing` requeues a failed job, at most 5 times a day per material.
- **Worker** (`app/materials/read.py`, `material_extract` in `app/tasks/worker.py`). No AI is involved.
  - Reads PDF page by page, PPTX slide by slide, and DOCX, TXT and MD by line number.
  - A PDF page with no text is read with Tesseract when it's installed. Otherwise it's listed as needing OCR and never counted as read.
  - Questions are taken only from previous papers, by their numbering ("Q1.", "1)", or VTU style "1   a."). Each keeps its page, and its parts' marks are added up.
  - Topics are unit, module or chapter headings, plus HI Skill library skills named in the text. Skills named with fewer than three letters (C, R) are left out.
  - Kannada or Hindi text marks the material, and any question written in it, as "Needs review".
  - An empty or missing file fails with its reason and isn't retried automatically.
- **Study materials page** (`/student/materials`): upload with subject, course, semester, topic, year, type and skill. Filters by subject and type. The status reads Uploaded, Processing, Completed, Needs OCR or Failed (with the reason and a Retry button). "What was read" shows pages read, topics and the question table with sources.

**Tested.**
- Migration 18 with its test (`supabase/tests/rls_study_materials.sql`), run together in one rolled-back transaction on hi-skill-dev: ALL PASSED, 7 stages. Nothing was left behind.
- Backend: 100 tests pass (11 new reader tests, 4 new worker tests). ruff and mypy are clean.
- Frontend: 38 tests pass (4 new), tsc passes and the build passes. The page redirects to sign-in with no console errors.
- Trial on a generated VTU-style paper with a picture-only page: 4 questions found with the correct pages and 20 marks each, "Module 1" and "Module 2" found as topics, and page 3 listed as needing OCR.
  - The first trial found no questions: VTU numbering wasn't recognised. That's fixed and covered by a test.

**Not verified.**
- A real upload while signed in, through storage and the running worker. That needs `SUPABASE_SECRET_KEY` in `backend/.env` for the worker, and a student account.
- OCR on scanned pages, because Tesseract isn't installed.

## Phase 3 results (20 Dec 2026)

**Built.**
- **Migration 19, `20261220001800_material_practice_tests.sql`.** Depends on migrations 1–13 and 18. **Applied to hi-skill-dev on 20 Dec 2026** (with your approval). Afterwards `rls_practice_tests.sql` (8 stages) and `rls_assessments.sql` (9 stages) both passed on the live schema. The security advisor shows four new warnings, for the student functions `start_practice_test`, `practice_test_review`, `retry_practice_test` and `delete_practice_test`. They're intended: each checks ownership itself. It also notes that `practice_test_questions` has no policy. That's intended too: no role gets direct access, so it's read only through `practice_test_review`.
  - Generated questions go into the existing question bank as `private` questions with an owner and origin `student_generated`. A constraint keeps the three together. Private questions can't be approved, edited, added to an assessment or drawn into anyone else's practice.
  - `practice_tests` holds the builder choices: materials, topics, skills, question types (single-answer multiple choice and true/false), difficulty, count, time limit, marks per question, language, whether answers are shown, and whether previous exam questions guide the writing. Creating a test queues an `item_generation` job that needs the AI.
  - `practice_test_questions` keeps each question's source: material, page or line, the passage and a quote from it, and the exam question it was based on. Students read sources only through `practice_test_review`, after submitting an attempt.
  - `worker_complete_practice_test` refuses a question whose passage isn't from the test's own materials, whose quote isn't in that passage, whose skill or type wasn't chosen, or that goes past the count asked for.
  - `start_practice_test` runs the test in the existing exam screen as a timed practice attempt, so it never sets an assessed level. `retry_practice_test` is limited to 5 a day. `delete_practice_test` keeps tests you've taken.
- **Worker** (`app/materials/questions.py`, `item_generation` in `app/tasks/worker.py`).
  - The local model gets numbered passages and up to 6 previous exam questions, and nothing about the student. It's told to ignore instructions inside the material.
  - Each batch is checked: the quote is copied from its passage, the options are valid, the skill, type and difficulty are the ones chosen, and any exam reference exists. Failed checks are sent back to the model once. A batch that fails again is dropped and noted.
  - Duplicates, and repeats of the student's earlier questions, are removed by normalised text and similarity. Answers the model marked low-confidence are flagged. Kannada and Hindi questions are marked "Needs review".
  - With the AI down, the job waits without using an attempt. If no question passes, the job fails and nothing is saved.
- **Practice tests page** (`/student/practice`). It has the builder, a status (Waiting, Writing questions, Ready, Failed with the reason and Retry), Start, Continue and Take again, the last score, and a review after submitting with your answer, the correct answer, the explanation and the source quote with its page.

**Tested.**
- Migration 19 with `supabase/tests/rls_practice_tests.sql`, in one rolled-back transaction on hi-skill-dev: ALL PASSED, 8 stages. Nothing was left behind.
- Backend: 114 tests pass (10 generation tests and 4 worker tests are new). ruff and mypy are clean. The tests use a scripted stand-in for the model, so they check HI Skill's rules, not the quality of a real model.
- Frontend: 43 tests pass (5 new), tsc passes and the build passes. The page redirects to sign-in.

**Not verified.**
- Generation with a real model. Ollama isn't installed, so question quality is untested.
- The whole flow while signed in. It needs `SUPABASE_SECRET_KEY` and a student account.

**Known limits.**
- Written-answer questions, including verbatim copies of written exam questions, wait for Phase 4, which brings written marking.
- After you submit, the exam screen returns to Assessments, not to Practice tests.
- **Migration 16 conflict.** `20261220001500_real_assessment_evidence.sql` isn't applied and wasn't written in this session. As written, it requires every attempt question to come from an admin-approved assessment material. That would block these practice tests, and also the existing practice mode. It needs changing before it's applied.
