# HI Skill — Deployment guide

This guide covers hosting HI Skill on a Linux server or in a container. You do not need to deploy to follow it.

HI Skill has three parts:

- `frontend/`: React + Vite static site. Build it with `npm run build` and serve `frontend/dist`.
- `backend/`: FastAPI API and a background worker (Python 3.12).
- Supabase: hosted Postgres, Auth and Storage. Migrations live in `supabase/migrations/`.

Ollama and Tesseract are optional. Features that need them show an honest "not available" state when they are absent.

## 1. Ports and processes

| Process | Port | Notes |
|---|---|---|
| Frontend static site | 80 / 443 | Served by nginx or a static host. |
| Backend API | `PORT` (fallback 8000) | `python -m app` listens on `HOST:PORT` (default `0.0.0.0:8000`). |
| Backend worker | none | Long-running process: `python -m app.tasks.worker`. Run one or more copies. |
| Ollama (optional) | 11434 | Local model server. Set `OLLAMA_URL` to its base URL. |
| Supabase | managed | Hosted service; no local port on the server. |

The API health endpoint is `GET /api/v1/health` (prefix from `API_PREFIX`). It returns `{"status":"ok","version":"0.1.0"}`.

## 2. Required configuration

Create `backend/.env` from `backend/.env.example`. Never commit `.env` files or secrets.

Backend variables:

| Variable | Required | Purpose |
|---|---|---|
| `ENVIRONMENT` | yes | Set `production` on a hosted server. This disables the interactive `/api/v1/docs` page. |
| `CORS_ORIGINS` | yes in production | Frontend origin(s), for example `["https://app.example.com"]` or comma-separated `https://app.example.com,https://www.example.com`. No `*`. The app refuses to start in production without it. |
| `SUPABASE_URL` | yes | Supabase project URL. |
| `SUPABASE_PUBLISHABLE_KEY` | yes | Publishable (anon) key. Safe for the browser. |
| `SUPABASE_SECRET_KEY` | yes | Secret key. Server only. Bypasses RLS. Never put it in `frontend/`. |
| `RECRUITER_EMAIL_DOMAIN` | yes | Synthetic email domain for recruiter usernames. Must match `VITE_RECRUITER_EMAIL_DOMAIN`. |
| `HOST`, `PORT` | no | Bind address and port for `python -m app`. Defaults `0.0.0.0`, `8000`; hosting platforms usually set `PORT`. |
| `API_PREFIX` | no | Default `/api/v1`. Change only if you also change `VITE_API_URL` and the proxy. |
| `AI_PROVIDER` | no | `ollama` (default) or `none`. |
| `OLLAMA_URL` | no | Base URL of Ollama, for example `http://127.0.0.1:11434`. Empty means AI is unavailable. |
| `OLLAMA_MODEL_CODE`, `OLLAMA_TIMEOUT_SECONDS` | no | Model and timeout for AI evaluation. |
| `WORKER_POLL_SECONDS` | no | Worker idle polling interval. |
| `TESSERACT_CMD`, `OCR_LANGUAGES` | no | OCR binary and language packs. |
| `GITHUB_TOKEN` | no | Optional token for reading public repositories. |
| `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`, `ADZUNA_COUNTRY` | no | Live job market. Empty shows "not connected". |

Frontend variables (build-time, `VITE_*` only; never put secrets here):

| Variable | Required | Purpose |
|---|---|---|
| `VITE_API_URL` | yes | Full backend base URL including `/api/v1`, for example `https://api.example.com/api/v1`, or `/api/v1` when nginx proxies `/api` to the backend. |
| `VITE_SUPABASE_URL` | yes | Supabase project URL. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | yes | Supabase publishable (anon) key. |
| `VITE_RECRUITER_EMAIL_DOMAIN` | yes | Same value as backend `RECRUITER_EMAIL_DOMAIN`. |
| `VITE_RECRUITER_DEMO` | no | Local demo only. Leave empty in production. |

Vite embeds these values at build time. Rebuild the frontend after any change.

## 3. Database setup (needs a live Supabase project)

1. Create a Supabase project and copy its URL, publishable key and secret key into `backend/.env` and the frontend build settings.
2. Apply all migrations in filename order from `supabase/migrations/`:

   ```text
   20261220000000_identity_and_audit.sql
   20261220000100_core_slice.sql
   20261220000200_seed_skills.sql
   20261220000300_application_snapshot.sql
   20261220000400_admin_actions.sql
   20261220000500_inactive_accounts.sql
   20261220000600_student_evidence.sql
   20261220000700_no_active_content.sql
   20261220000800_task_queue_and_findings.sql
   20261220000900_fix_recompute_skill_labels.sql
   20261220001000_worker_heartbeat.sql
   20261220001100_assessments.sql
   20261220001200_fix_finish_attempt.sql
   20261220001300_recruiter_password_setup.sql
   20261220001400_recruiter_google.sql
   20261220001500_real_assessment_evidence.sql
   20261220001600_career_roles.sql
   20261220001700_study_materials.sql
   20261220001800_material_practice_tests.sql
   20261220001900_employer_registration.sql
   20261220002000_company_verification_and_jobs.sql
   20261220002100_evidence_verification.sql
   ```

   With the Supabase CLI linked to the hosted project:

   ```bash
   supabase link --project-ref <project-ref>
   supabase db push
   supabase test db
   ```

   `supabase test db` runs `supabase/tests/rls_evidence_verification.sql`. Without the CLI, paste each migration file into the Supabase SQL editor in the order above. Do not reorder the files: later migrations depend on earlier tables and functions.
3. In Supabase Dashboard → Authentication → URL Configuration, set **Site URL** to the production frontend URL (for example `https://app.example.com`) and add `https://app.example.com/**` to **Redirect URLs**. Add the Google callback URL `https://app.example.com/recruiter/google/callback` if recruiter Google sign-in is used.
4. Configure email (SMTP) in Supabase Auth so students receive confirmation and recovery emails.
5. Create the first administrator (asks for the password on the terminal):

   ```bash
   cd backend
   .venv/bin/python -m scripts.create_admin
   ```

## 4. Linux server deployment

Prerequisites: Python 3.12, Node.js 20 or newer (tested on Node 24), npm, git, and nginx for serving the frontend. Install Tesseract only if OCR is needed.

### 4.1 Install and build the backend

```bash
git clone https://github.com/SHASHEKANTH/iit_dharward.git
cd iit_dharward
git checkout feature/evidence-based-skill-verification

cd backend
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install .
cp .env.example .env
# Edit .env: set ENVIRONMENT=production, CORS_ORIGINS, SUPABASE_*, etc.
```

Run the API tests and checks before starting (optional on the server, recommended):

```bash
python -m pip install ".[dev]"
python -m pytest -q
python -m ruff check .
python -m mypy app
```

### 4.2 Start the API

```bash
cd /opt/iit_dharward/backend
. .venv/bin/activate
python -m app
```

`python -m app` reads `HOST` and `PORT` from the environment or `backend/.env` and falls back to `0.0.0.0:8000`. A hosting platform that sets `PORT` needs no extra argument. The equivalent uvicorn command is:

```bash
.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}"
```

Check the health endpoint:

```bash
curl http://127.0.0.1:8000/api/v1/health
```

In production `ENVIRONMENT=production` hides the interactive `/api/v1/docs` page. The OpenAPI schema stays at `/api/v1/openapi.json`. Keep the process running with systemd, supervisor or your hosting platform. Example systemd unit (`/etc/systemd/system/hi-skill-api.service`):

```ini
[Unit]
Description=HI Skill API
After=network.target

[Service]
User=hiskill
WorkingDirectory=/opt/iit_dharward/backend
EnvironmentFile=/opt/iit_dharward/backend/.env
ExecStart=/opt/iit_dharward/backend/.venv/bin/python -m app
Restart=always

[Install]
WantedBy=multi-user.target
```

### 4.3 Start the worker

Run the worker in a separate process. It reads the same `backend/.env`. It needs `SUPABASE_SECRET_KEY`.

```bash
cd /opt/iit_dharward/backend
. .venv/bin/activate
python -m app.tasks.worker
```

It logs whether AI and OCR are ready. It has no port or HTTP health endpoint. Restart it after changing `.env`. Example systemd unit (`/etc/systemd/system/hi-skill-worker.service`) is the same as the API unit, with `Description=HI Skill worker` and `ExecStart=/opt/iit_dharward/backend/.venv/bin/python -m app.tasks.worker`.

### 4.4 Build the frontend

```bash
cd /opt/iit_dharward/frontend
npm ci
VITE_API_URL="https://api.example.com/api/v1" \
VITE_SUPABASE_URL="https://<project-ref>.supabase.co" \
VITE_SUPABASE_PUBLISHABLE_KEY="<publishable-key>" \
VITE_RECRUITER_EMAIL_DOMAIN="recruiters.hiskill.invalid" \
npm run build
```

The output is `frontend/dist/`. You can also put the same variables in `frontend/.env.production` before running `npm run build`. For local development only, `npm run dev` serves port 5173.

### 4.5 Serve the frontend with nginx (with SPA deep-link fallback)

The app is a single-page app with browser routes such as `/student/verified` and `/recruiter/candidates`. The web server must return `index.html` for any route, or a refresh on a deep link returns 404.

Recommended: serve the frontend and proxy `/api` to the backend on the same domain, and build with `VITE_API_URL=/api/v1`. Example `/etc/nginx/sites-available/hi-skill`:

```nginx
server {
    listen 80;
    server_name app.example.com;

    root /opt/iit_dharward/frontend/dist;
    index index.html;

    # SPA deep-link fallback: page refresh returns index.html, not 404.
    location / {
        try_files $uri $uri/ /index.html;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Enable it and reload nginx:

```bash
sudo ln -s /etc/nginx/sites-available/hi-skill /etc/nginx/sites-enabled/hi-skill
sudo nginx -t
sudo systemctl reload nginx
```

Terminate HTTPS at nginx (for example with certbot). If you build with `VITE_API_URL=/api/v1`, the frontend calls the same origin and nginx forwards it to the API. If the API runs on another hostname (for example `https://api.example.com/api/v1`), set backend `CORS_ORIGINS` to the frontend origin and skip the `location /api/` block.

### 4.6 Static hosts (Netlify, Cloudflare Pages, Vercel, S3/CloudFront)

- `frontend/public/_redirects` contains `/* /index.html 200`. Vite copies it into `frontend/dist`, so Netlify and Cloudflare Pages handle deep links automatically.
- Vercel: add a rewrite of all paths to `/index.html`, or use the same `_redirects` rule if your host reads it.
- S3 + CloudFront: set the error document for 403 and 404 to `/index.html`.
- Any static host: serve `frontend/dist` and add the same fallback rule: return `index.html` for unknown paths.

Set `VITE_API_URL` to the full backend URL before `npm run build`. Rebuild after changing it.

## 5. Container deployment

These are example recipes. Docker is not installed on the development machine, so they were not built or run there. Replace image names and environment placeholders.

Create `backend/Dockerfile` from the repo root:

```dockerfile
FROM python:3.12-slim
WORKDIR /app
COPY backend/pyproject.toml ./
COPY backend/app ./app
COPY backend/scripts ./scripts
RUN pip install --no-cache-dir .
ENV HOST=0.0.0.0 PORT=8000
EXPOSE 8000
CMD ["python", "-m", "app"]
```

Build the API image from the repo root and run the API and worker containers:

```bash
docker build -f backend/Dockerfile -t hi-skill-api .
docker run -d --name hi-skill-api -p 8000:8000 --env-file backend/.env hi-skill-api
docker run -d --name hi-skill-worker --env-file backend/.env hi-skill-api python -m app.tasks.worker
```

The API uses `PORT` from the container environment (fallback 8000). The worker has no port. On platforms that inject `PORT`, leave it unset in `--env-file` or let the platform override it.

Create `frontend/Dockerfile` and `deploy/nginx.conf` (with the nginx `server` block from §4.5, using `root /usr/share/nginx/html;`) from the repo root:

```dockerfile
FROM node:22-alpine AS build
WORKDIR /app
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
ARG VITE_API_URL=/api/v1
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_PUBLISHABLE_KEY
ARG VITE_RECRUITER_EMAIL_DOMAIN=recruiters.hiskill.invalid
ENV VITE_API_URL=$VITE_API_URL \
    VITE_SUPABASE_URL=$VITE_SUPABASE_URL \
    VITE_SUPABASE_PUBLISHABLE_KEY=$VITE_SUPABASE_PUBLISHABLE_KEY \
    VITE_RECRUITER_EMAIL_DOMAIN=$VITE_RECRUITER_EMAIL_DOMAIN
RUN npm run build

FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
```

Build and run the frontend (put the publishable key on the command line, never the secret key):

```bash
docker build -f frontend/Dockerfile \
  --build-arg VITE_API_URL=/api/v1 \
  --build-arg VITE_SUPABASE_URL="https://<project-ref>.supabase.co" \
  --build-arg VITE_SUPABASE_PUBLISHABLE_KEY="<publishable-key>" \
  -t hi-skill-web .
docker run -d --name hi-skill-web -p 80:80 hi-skill-web
```

The `deploy/nginx.conf` must contain `try_files $uri $uri/ /index.html;` so deep links work. If the frontend and API are separate containers, use the API container's public URL for `VITE_API_URL` and set `CORS_ORIGINS` on the API container to the frontend origin.

## 6. Post-deploy checks

1. `curl -fsS http://127.0.0.1:8000/api/v1/health` returns `{"status":"ok","version":"0.1.0"}`.
2. Open `https://app.example.com/` and refresh a deep link such as `/student/verified`; it must load, not 404.
3. Sign in as a student, open a job, and confirm browser requests go to your `VITE_API_URL` with no CORS error.
4. Open `/api/v1/ai/status` (or `/api/v1/ai/status` through the proxy). If Ollama is not configured it reports `available: false` with an honest reason.
5. Check the worker logs show it started and did not exit.

## 7. What needs a live database

These steps cannot be verified without a live Supabase project:

- Applying migrations 1–22 and running `supabase test db` (RLS tests).
- Creating the first admin account with `scripts.create_admin`.
- Real student/recruiter sign-in, data writes, storage uploads and PDF downloads.
- Auth redirect URLs and SMTP email delivery.

The backend tests use fakes and do not need a live database. The frontend node tests cover pure helpers. The static build does not need a live database.
