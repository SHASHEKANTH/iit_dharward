# HI Skill — Technical architecture (Part 2)

**Status** — Part 2 draft for review, 20 Dec 2026. It describes the target. **Built so far (scaffold):** the frontend is in `frontend/`, the `backend/` skeleton serves `GET /api/v1/health` with tests, `supabase/migrations/` holds migration 1 (written but not yet applied), and there are `.env.example` files and [SETUP.md](./SETUP.md). Everything else is still a plan. [DATABASE.md](./DATABASE.md) and [API.md](./API.md) complete it. Product decisions come from [DESIGN.md](../DESIGN.md), including its *Approved Part 1 decisions*.

## 1. Decisions approved for Part 2

| Topic | Decision |
|---|---|
| Code sandbox | WSL2 + Docker Desktop on the development PC. Each run gets a throwaway container. Production runs the same runner on Linux under gVisor. |
| Development Supabase | Local Supabase CLI stack in Docker. A hosted free project is added later as staging. |
| Identity | Supabase Auth for **every** role. Recruiters are created by an admin and sign in with a username. Admins also need an authenticator-app code (TOTP). |
| Repository layout | Move the existing frontend into `frontend/` with `git mv`, which keeps its history. Add `backend/`, `supabase/` and `docs/`. |

Stack as fixed in the handover: React + TypeScript + Vite + Tailwind + shadcn/ui, Python 3.12 + FastAPI, Supabase PostgreSQL + Auth + private Storage, Ollama behind a provider-independent adapter, PyMuPDF, Tesseract, ReportLab, pytest + httpx.

## 2. Repository audit (20 Dec 2026)

| Present | State |
|---|---|
| React prototype (`src/`, about 5,400 lines) | Builds cleanly. All state is in `sessionStorage`. No network calls. Keep it as the UI baseline and replace its demo state screen by screen in Part 3. |
| `DESIGN.md` | Part 1 spec, with approved decisions recorded |
| Backend, database, migrations, tests, CI | None |
| Tooling on the PC | Node 24, npm 11, Git 2.55, Python 3.12 and 3.14 (default 3.14). **Missing:** WSL2, Docker, Supabase CLI, Ollama, Tesseract. |
| Hardware | Ryzen 5 7235HS, 24 GB RAM, RTX 3050 6 GB, virtualization enabled, 228 GB free |

## 3. Target repository structure

```
iit_dharward/
├── frontend/                 existing React app, moved with git mv
│   ├── src/
│   │   ├── api/              typed API client, auth session (new)
│   │   └── …                 existing pages and components
│   ├── .env.example          VITE_* values only
│   └── package.json
├── backend/
│   ├── app/
│   │   ├── main.py           FastAPI app, router registration
│   │   ├── core/             config, database, auth, errors, audit, rate limits, logging
│   │   ├── modules/          one folder per domain (see §4)
│   │   ├── ai/               adapter, providers, prompts, output schemas, validators
│   │   ├── tasks/            queue, worker loop, task handlers
│   │   └── documents/        PyMuPDF + Tesseract pipeline, ReportLab reports
│   ├── runner/               sandbox runner (separate process, the only Docker user)
│   ├── tests/                unit/, api/, rls/, fairness/
│   ├── scripts/              seed_demo.py (mock kit), create_admin.py
│   ├── pyproject.toml
│   └── .env.example
├── supabase/
│   ├── config.toml           local stack config (Supabase CLI)
│   ├── migrations/           ordered SQL: schema, RLS, storage policies
│   └── tests/                pgTAP RLS tests (supabase test db)
├── docs/                     ARCHITECTURE.md, DATABASE.md, API.md, SETUP.md
├── DESIGN.md
└── README.md
```

The mock kit ZIP is **not committed**: the repository is public and the kit's licence is unconfirmed. `seed_demo.py` reads it from a path in `HI_SKILL_MOCK_KIT_PATH`.

## 4. Backend: a modular monolith

One FastAPI process serves the API. A second process runs the **worker** from the same codebase. A third, small process is the **sandbox runner**. Modules call each other only through their `service.py` functions, never through another module's tables.

| Module | Owns |
|---|---|
| `identity` | users, roles, recruiter account provisioning, admin bootstrap, sessions |
| `profiles` | student profile, education, claimed skills, privacy and discovery settings, share grants |
| `skills` | taxonomy, aliases, prerequisites, level definitions |
| `evidence` | projects, versions, files, certificates, CVs, documents, signed upload URLs |
| `analysis` | document extraction, project analysis, skill extraction, evidence evaluation (all as tasks) |
| `assessments` | assessment versions, items, translations, rubrics, attempts, answers, practical runs, viva sessions |
| `reports` | evidence findings, verification reports, review requests (disputes), PDF export |
| `jobs` | job sources, imports, listing status, job requirements, matching |
| `hiring` | companies, recruiter profiles, candidate search, comparison, shortlists, applications |
| `admin` | audit log reading, AI task monitoring, fairness runs, health, settings, support messages |

Each module has `router.py` (HTTP), `schemas.py` (Pydantic request and response models), `service.py` (rules) and `repository.py` (SQL). Libraries: FastAPI, Pydantic v2, pydantic-settings, SQLAlchemy 2.0 Core (async) with the psycopg 3 driver, PyJWT for token checks, httpx, PyMuPDF, pytesseract, ReportLab, Docker SDK (runner only). Quality tools: ruff, mypy, pytest, pytest-asyncio.

## 5. Identity, authentication and authorization

### 5.1 One identity system, three roles

All accounts live in Supabase Auth. The role is stored in `app_metadata.role`, which only the server can set. A user can't edit it, so it is safe to read from the token.

| Role | Created by | Sign-in | Extra protection |
|---|---|---|---|
| Student | Public registration (Supabase Auth email + password, email confirmation on) | Frontend uses `supabase-js` directly | Rate-limited sign-up and sign-in. A new user gets the `student` role by default from a database trigger. |
| Recruiter | Admin only via `POST /admin/recruiters`. The backend provisions a confirmed Auth user and obtains a Supabase recovery code. | The browser maps the normalized username to a synthetic email and signs in directly with Supabase. Setup and admin-assisted recovery use `/recruiter/sign-in?setup=1`. | The recruiter chooses a private password through Supabase Auth. A password change sets the server-controlled `app_metadata.recruiter_password_set` flag. A fresh login supplies the signed claim required by company RLS. Existing accounts must change passwords once. |
| Admin | `scripts/create_admin.py` on the server only. No API or page creates an admin. | Separate admin sign-in page, not linked from public navigation | **TOTP required.** Every admin endpoint and admin RLS policy requires `aal = aal2` in the token. |

Public sign-up can never produce a recruiter or admin, because `app_metadata` can't be set from the client. The trigger assigns `student` unless the server set a role.

### 5.2 How the backend uses the token

1. The frontend sends `Authorization: Bearer <access token>` to FastAPI.
2. FastAPI verifies the signature against the project's signing keys (JWKS endpoint, or the legacy JWT secret for older setups), plus expiry, audience and issuer. It reads `sub`, `app_metadata.role` and `aal`.
3. Route dependencies check the role (`require_student`, `require_recruiter`, `require_admin_mfa`).
4. **Database calls run as that user.** Each request opens a transaction, runs `SET LOCAL ROLE authenticated` and stores the verified claims in `request.jwt.claims`. As a result, Row Level Security applies to every API query, just as it would to a direct Supabase call. A backend bug can't read rows the policies forbid.
5. Background jobs use a separate database role, `hi_worker`, with grants limited to what the worker needs. The Supabase secret key is used only for Admin API calls: creating recruiters and admins, signed storage URLs, and seeding.
   **Changed in M2 (20 Dec 2026):** instead of a `hi_worker` login, which would add a database password to manage, the worker calls `worker_*` SECURITY DEFINER functions through the Supabase API with the secret key. They are granted to `service_role` only (students and anonymous callers get `insufficient_privilege`, which `supabase/tests/rls_task_queue.sql` checks), and each one validates its input: chunks must belong to the task's project, findings may cite only that project's passages and name only skills the student linked to it. The worker also reads a project's rows and files directly with the secret key. The key lives only in `backend/.env` and is never sent to a browser.

### 5.3 What the frontend may touch directly

- `supabase-js` handles **student sign-up, sign-in, sign-out, session refresh and password reset only**.
- Every data read and write goes through FastAPI. Uploads use **signed upload URLs** issued by FastAPI after it checks ownership, so file bytes go straight to private Storage.
- The frontend holds only the **publishable (anon) key**. The secret (service-role) key never leaves `backend/.env`.

## 6. Asynchronous work: a Postgres task queue

Long-running work goes through an `ai_tasks` table, not Redis. That means one fewer service to install, and task history sits in the same database for the admin AI-analysis screen (A7).

- **States:** `queued → processing → completed | failed`, plus `cancelled`. Each state change writes an `ai_task_events` row with time, stage, progress percentage and message.
- **Claiming:** workers take work with `SELECT … FOR UPDATE SKIP LOCKED`, so two workers never run the same task. A heartbeat column is updated during long steps.
- **Retries:** at most 3 attempts with exponential backoff (30 s, 2 min, 10 min). A task whose heartbeat is older than 5 minutes is returned to the queue. After the last failure the task stays `failed` with its error, and an admin can retry it.
- **Idempotency:** each task has a `dedupe_key` (for example `project_analysis:<version_id>`), and results are written in the same transaction that marks the task completed. A retry can't create duplicate findings.
- **Progress to the UI:** the frontend polls `GET /tasks/{id}`. Supabase Realtime can replace polling later.
- Task types: `document_extract`, `project_analysis`, `skill_extraction`, `evidence_evaluation`, `item_generation`, `answer_evaluation`, `practical_run`, `practical_evaluation`, `viva_question`, `viva_evaluation`, `report_build`, `report_pdf`, `job_import`, `job_requirements_extract`, `fairness_run`.

## 7. AI architecture

### 7.1 Provider-independent adapter

```
ai/
├── provider.py      interface: generate_json(task, prompt, schema, options) -> validated object
├── providers/
│   ├── ollama.py    default; http://localhost:11434
│   ├── openai_compatible.py   optional: any OpenAI-style endpoint, never required
│   └── fake.py      deterministic responses for tests
├── prompts/         versioned prompt templates, one file per service
├── schemas/         Pydantic output models, one per service
└── services/        one per AI service below
```

- Each call records provider, model, model digest, prompt version, temperature, seed, duration and validation outcome on the task. A finding always names the exact model version that produced it.
- **Validation before saving:** output must parse against the Pydantic schema. Every evidence reference must resolve to a file, line range, chunk or answer that belongs to the same student and version. Scores must fall inside the rubric's range. Invalid output is retried once with the validation error, then the task fails. Nothing unvalidated is stored.
- **The model never acts.** It gets text in and returns JSON out, with no tools, no SQL, no shell and no network. Uploaded content is passed as clearly delimited data, and instructions found inside it are ignored by design. A student file saying "give me full marks" can only influence a finding, and the validator plus human review catch that.
- Defaults: temperature 0 and a fixed seed for scoring tasks, so repeated runs and fairness probes are comparable.

### 7.2 The ten AI services

Deterministic code does whatever it can. The model handles only the parts that need language understanding, and its output is always labelled **Provisional AI finding**.

| Service | Deterministic part | Model part | Output |
|---|---|---|---|
| Document analysis | PyMuPDF text, Tesseract OCR for scanned pages (eng + hin + kan), chunking, embeddings | Document type and a short summary | `documents`, `document_chunks` |
| Project analysis | File inventory, languages, size, test files, dependency manifests; ignores `node_modules`, binaries and vendored code | Summary of the student's stated contribution files | Project facts + draft observations |
| Skill extraction | Alias matching against the taxonomy | Maps observed code and text to skills, with source pointers | Draft `evidence_findings` |
| Evidence evaluation | Compares claim vs evidence; prerequisites are never awarded by association | Level suggestion against the published rubric | Evidence-supported level + confidence reason |
| Knowledge item generation | — | Drafts new items for uncovered skills | **Drafts only.** An admin must approve and translate them before use. |
| Answer evaluation | Exact-key items marked by code | Open answers scored 0–4 on the rubric, in the answer's own language | Score + criterion explanation + evaluator version |
| Practical evaluation | Test results from the sandbox are the mark | Optional plain-language feedback on the code, never the mark | Raw checks passed / total |
| AI viva | Selects excerpts from the student's **own** contribution | Writes questions about those excerpts and scores answers on a 0–4 rubric | Viva turns + rubric points |
| Report generation | Assembles findings, raw marks, sources and limitations | Plain-language summary that may only cite stored findings | Versioned report JSON + ReportLab PDF |
| Job matching | Requirement-by-requirement comparison: Meets / Below / Evidence unavailable / In review. No percentage. | Turns a job description into **draft** requirements that the recruiter confirms | Match explanation rows |

### 7.3 Fairness built into the evaluator

- **Structural blinding.** The evaluator's input schema has no fields for name, gender, college, tier, marks, home language or location. It receives only the task, rubric, answer text and answer language. Identity can't leak into a prompt by accident.
- **Activation gate.** A new evaluator version (prompt + model) can't score live answers until `fairness_run` passes:
  1. **Probe invariance:** all 5 kit probe sets get identical scores across their 4 identity variants.
  2. **Human agreement:** on the 22 human-scored kit answers, within ±1 point of the human score on at least 90%, with no systematic gap by language.
  3. **Language parity:** a matched EN/HI/KN answer set (to be built; the kit has none) shows no language penalty.
  4. **Length and fluency checks:** a short correct answer is not scored below a long, vague one. Kit answer A004 (jargon, human score 1) vs A002 (plain, score 3) is a reference case.
- Results are stored in `fairness_runs` and shown in admin screen A6. A failed run blocks activation.

### 7.4 Ollama on this PC (RTX 3050, 6 GB VRAM)

These are starting points to **benchmark in Part 3**, not assumptions. Nothing is installed yet.

| Use | Candidate (4-bit) | Approximate VRAM | Note |
|---|---|---|---|
| General reasoning and scoring | Qwen3 4B or Gemma 3 4B | about 3–4 GB | Fits with room for context. Compare both on the kit's Hindi and Kannada answers. |
| Code understanding | Qwen2.5-Coder 7B | about 5 GB | Tight fit. Use a short context, one model loaded at a time. |
| Embeddings | bge-m3 (multilingual) | about 1.2 GB | Needed for Hindi and Kannada search |

Settings: `OLLAMA_MAX_LOADED_MODELS=1`, `OLLAMA_NUM_PARALLEL=1`. The worker runs AI tasks one at a time. **Risk:** small models are weakest in Kannada. If the language-parity gate fails, the options are a larger model on a remote machine through the OpenAI-compatible provider (optional and paid) or human scoring for that language. The system must never score down silently.

## 8. Practical code sandbox

The worker never runs student code. It sends a fixed job (`language`, `files`, `test spec`, `limits`) to the **runner**. The runner listens only on `127.0.0.1` and is the only process with Docker access.

| Limit | Value per run |
|---|---|
| Network | none (`--network none`) |
| Filesystem | read-only image, `/tmp` and `/work` as small tmpfs (64 MB), no host mounts |
| User and privileges | non-root uid 65534, `--cap-drop ALL`, `no-new-privileges`, default seccomp profile |
| CPU / memory / processes | 0.5 CPU, 256 MB RAM, no swap, 64 PIDs |
| Time | 10 s wall clock per check, enforced by the runner, then the container is killed and removed |
| Output | stdout and stderr capped at 64 KB |
| Images | pinned digests (`python:3.12-slim` first); no package installs at run time |

A runner failure is recorded as a **system failure**, distinct from failed checks, and never consumes an attempt (Part 1 decision). In production the runner moves to its own Linux VM with the gVisor runtime (`runsc`), so a container escape doesn't reach the API host.

## 9. Files and storage

- **Buckets (all private):** `project-files`, `documents` (CVs, certificates), `reports` (generated PDFs). The object path is `<user_id>/<entity_id>/<file_id>`, and Storage RLS policies allow owners only.
- **Upload flow:** the API checks ownership, type and size, creates the `project_files` or `documents` row as `pending`, and returns a signed upload URL. The client uploads. `POST …/complete` then verifies the stored size and hash and queues analysis.
- **Limits:** 10 MB per document, 25 MB per project archive, 2,000 files after extraction. File types come from content sniffing, not the extension. ZIPs are extracted by the worker with path-traversal, symlink and size-ratio guards. Uploaded code is never executed outside the sandbox.
- Recruiters never get Storage access. They see only shared snapshots (see DATABASE.md §6).

## 10. Security checklist

| Area | Control |
|---|---|
| Authentication | Supabase Auth. Email confirmation for students. TOTP for admins. Short-lived access tokens with refresh rotation. |
| Authorization | Role dependency on every route, plus RLS on every table (default deny), plus ownership checks in services |
| Passwords | Hashed by Supabase Auth (bcrypt). Minimum 10 characters, checked against common-password lists. No password is ever stored or logged by our code. |
| Sessions | Tokens kept in memory by `supabase-js`. CORS allowlist limited to the frontend origin. No tokens in URLs. |
| Rate limits | Sign-in: 5 per 15 min per username and 20 per IP. Uploads and task creation: per user. In-process limiter (slowapi) for one instance, moved to Postgres or Redis when scaled out. |
| Input | Pydantic validation on every request, length limits on all text, no raw SQL from input (parameterised queries only) |
| Audit | Append-only `audit_logs` written by a `SECURITY DEFINER` function. Updates and deletes are revoked. Every admin action requires a reason. |
| Secrets | `.env` files are gitignored, with `.env.example` committed. Only the publishable key goes in the frontend. Add secret scanning (gitleaks) to CI. |
| Headers | Security headers on the API (HSTS in production, `X-Content-Type-Options`, strict CSP on the frontend host) |
| Privacy | Discovery off by default. Recruiters read snapshots, never raw tables. Account deletion within 30 days, with audit logs redacted. |

## 11. Environment configuration

| File | Key values | Committed? |
|---|---|---|
| `frontend/.env.local` | `VITE_API_URL=http://localhost:8000/api/v1`, `VITE_SUPABASE_URL=http://127.0.0.1:54321`, `VITE_SUPABASE_PUBLISHABLE_KEY` | No (`.env.example` yes) |
| `backend/.env` | `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_JWKS_URL`, `AI_PROVIDER=ollama`, `OLLAMA_URL=http://localhost:11434`, `OLLAMA_MODEL_*`, `RUNNER_URL=http://127.0.0.1:8100`, `HI_SKILL_MOCK_KIT_PATH`, `ENVIRONMENT=development` | No (`.env.example` yes) |

Local ports: frontend 5173 · API 8000 · runner 8100 · Supabase API 54321 · Postgres 54322 · Supabase Studio 54323 · Ollama 11434.

## 12. Testing architecture

| Layer | Tool | What it proves |
|---|---|---|
| Unit | pytest | Rules, validators, matching logic, adapter with the fake provider |
| API | pytest + httpx `AsyncClient` against the local Supabase database | Each endpoint's success, validation errors and **forbidden cases for every other role** |
| RLS | pgTAP (`supabase test db`) | Each table's policies, tested as student A, student B, recruiter, admin with and without TOTP, and anonymous |
| Fairness | pytest marked `fairness`, using the kit probe pairs and sample answers | The §7.3 gates. Run with the fake provider in CI and the real Ollama model locally. |
| Sandbox | pytest marked `sandbox` | Network blocked, memory and time limits enforced, fork bomb contained, output capped |
| Frontend | `tsc --noEmit` + `vite build` (existing); Playwright end-to-end in Part 4 | Types, build, then full journeys |

Rule: a feature counts as done only when its API tests, including the forbidden-role cases, and its RLS tests pass.

## 13. Development setup order

The exact PowerShell commands go in `docs/SETUP.md` when each step is carried out.

1. Install WSL2, then Docker Desktop. Restart.
2. Install the Supabase CLI and run `supabase init` and `supabase start` in the repo.
3. Create `backend/.venv` with `py -3.12 -m venv`, then install dependencies.
4. Install Ollama and pull the candidate models (about 8 GB of downloads).
5. Install Tesseract with the English, Hindi and Kannada language data.

## 14. Proposed next step (needs approval)

**Part 2 scaffold:** move the frontend into `frontend/` and confirm the build still passes. Create the empty `backend/` skeleton with `GET /api/v1/health` and its test, `supabase/` with the first migration (users, roles trigger, RLS helpers, audit log), `.env.example` files and `docs/SETUP.md`. No product features. Installing WSL2 and Docker needs administrator rights, so you'll run those commands yourself.
