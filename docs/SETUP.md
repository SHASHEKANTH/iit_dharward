# HI Skill — Development setup (Windows)

Each step says which terminal to use and where to run it. **Status** shows what has actually been checked on the development PC. Run commands one at a time and check the output before moving on.

- **Normal PowerShell:** Start menu → *Windows PowerShell*.
- **Administrator PowerShell:** Start menu → right-click *Windows PowerShell* → *Run as administrator*.
- The project folder is `C:\Users\admin\Downloads\iit_dharward`.

## 1. Frontend · ✅ checked 20 Dec 2026

Normal PowerShell:

```powershell
cd C:\Users\admin\Downloads\iit_dharward\frontend
```

```powershell
npm ci
```

```powershell
npm run dev
```

Open <http://localhost:5173/>. Stop the server with **Ctrl+C**. To type-check and build: `npm run build`.

## 2. Backend API · ✅ checked 20 Dec 2026

Python 3.12 is the target. This PC's default `python` is 3.14, so always create the environment with `py -3.12`.

Normal PowerShell:

```powershell
cd C:\Users\admin\Downloads\iit_dharward\backend
```

```powershell
py -3.12 -m venv .venv
```

```powershell
.\.venv\Scripts\python -m pip install -e ".[dev]"
```

```powershell
Copy-Item .env.example .env
```

Run the tests and checks:

```powershell
.\.venv\Scripts\python -m pytest
```

```powershell
.\.venv\Scripts\python -m ruff check .
```

```powershell
.\.venv\Scripts\python -m mypy app tests
```

Start the API, then open <http://127.0.0.1:8000/api/v1/health> and the interactive docs at <http://127.0.0.1:8000/api/v1/docs>:

```powershell
.\.venv\Scripts\python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

The commands call `.\.venv\Scripts\python` directly, so there's no need to activate the environment. Activation scripts are often blocked by the PowerShell execution policy.

## 2a. Hosted Supabase project (hi-skill-dev) · needs four steps from you

The database runs on a free hosted Supabase project in Mumbai. Migrations 1–6 are applied.
These steps need your dashboard login or your password, so only you can do them.

1. **Redirect URLs.** Dashboard → Authentication → URL Configuration. Set *Site URL* to
   `http://localhost:5173` and add `http://localhost:5173/**` to *Redirect URLs*.
2. **Email sender.** Supabase's built-in sender only delivers to members of your Supabase
   team, so real students won't get confirmation emails. Dashboard → Authentication → SMTP
   Settings: add a free sender such as Brevo or Resend.
3. **Secret key for the API.** Dashboard → Project Settings → API keys → *Secret keys*. Copy it
   into `backend/.env` as `SUPABASE_SECRET_KEY=`. Never put it in `frontend/`. Restart the API.
4. **Create your administrator account** (asks for your password, which isn't shown):

```powershell
cd backend; .venv\Scripts\python.exe -m scripts.create_admin
```

Then open `http://localhost:5173/admin/sign-in`, sign in, and scan the QR code with an
authenticator app (Google Authenticator, Microsoft Authenticator or similar).

## 3. WSL2 · ⏳ not installed yet

Required by Docker Desktop. Virtualization is already enabled on this PC.

Administrator PowerShell:

```powershell
wsl --install --no-distribution
```

Restart Windows, then in Administrator PowerShell:

```powershell
wsl --update
```

```powershell
wsl --status
```

`wsl --status` should report default version 2.

## 4. Docker Desktop · ⏳ not installed yet

Needed for local Supabase and the code sandbox. Docker Desktop is free for personal use, education, non-commercial open source and small businesses. Check Docker's current terms if HI Skill becomes a larger company.

Administrator PowerShell:

```powershell
winget install -e --id Docker.DockerDesktop
```

Restart, open Docker Desktop once and accept its terms yourself. In **Settings → General**, keep **Use the WSL 2 based engine** ticked. Then, in normal PowerShell:

```powershell
docker run --rm hello-world
```

Docker uses about 2–4 GB of RAM while running. Quit it from the tray icon when you aren't developing.

## 5. Supabase CLI and local stack · ⏳ not installed yet

Normal PowerShell. Install Scoop, the package manager Supabase recommends for Windows, then the CLI:

```powershell
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
```

```powershell
Invoke-RestMethod -Uri https://get.scoop.sh | Invoke-Expression
```

```powershell
scoop bucket add supabase https://github.com/supabase/scoop-bucket.git
```

```powershell
scoop install supabase
```

Start the local stack from the project folder. Docker Desktop must be running.

```powershell
cd C:\Users\admin\Downloads\iit_dharward
```

```powershell
supabase init
```

`supabase init` creates `supabase/config.toml` and keeps the existing `supabase/migrations/` folder. If it asks about editor settings, answer **N**.

```powershell
supabase start
```

```powershell
supabase status
```

`supabase status` prints the local URLs and keys. Put the **publishable/anon** key in `frontend/.env.local` and the **secret/service_role** key in `backend/.env`, and never the other way round. Apply and re-test all migrations from scratch:

```powershell
supabase db reset
```

Studio, the local database browser, opens at <http://127.0.0.1:54323>. Stop the stack with `supabase stop`.

## 6. Ollama · ⏳ not installed yet

Normal PowerShell:

```powershell
winget install -e --id Ollama.Ollama
```

Limit Ollama to one model at a time on the 6 GB GPU. Run these, then restart Ollama from the tray icon:

```powershell
setx OLLAMA_MAX_LOADED_MODELS 1
```

```powershell
setx OLLAMA_NUM_PARALLEL 1
```

Download the candidate models, about 9 GB in total. These are for benchmarking in Part 3, not final choices.

```powershell
ollama pull qwen3:4b
```

```powershell
ollama pull gemma3:4b
```

```powershell
ollama pull qwen2.5-coder:7b
```

```powershell
ollama pull bge-m3
```

Check with:

```powershell
ollama list
```

## 7. Tesseract OCR · ⏳ not installed yet

Administrator PowerShell:

```powershell
winget install -e --id UB-Mannheim.TesseractOCR
```

During setup, under **Additional language data**, tick **Hindi** and **Kannada**. If the installer ran silently and skipped that page, rerun it from *Settings → Apps*. Then in normal PowerShell:

```powershell
& "C:\Program Files\Tesseract-OCR\tesseract.exe" --list-langs
```

The list must include `eng`, `hin` and `kan`.

The installer doesn't add Tesseract to PATH, so tell HI Skill where it is. Add this line to `backend\.env`:

```
TESSERACT_CMD=C:\Program Files\Tesseract-OCR\tesseract.exe
```

## 8. Analysis worker · runs once the secret key is in backend/.env

The worker reads submitted projects and runs the AI review. Without Ollama it still reads the
files and repository, then the AI step waits and shows "Waiting for the AI service" until Ollama
is running. It needs `SUPABASE_SECRET_KEY` in `backend\.env` (SETUP §2a).

The project analysis uses `qwen2.5-coder:7b`, so pull it first if you haven't:

```powershell
ollama pull qwen2.5-coder:7b
```

Start the worker in its own PowerShell window and leave it running:

```powershell
cd backend; .venv\Scripts\python.exe -m app.tasks.worker
```

It logs whether the AI service and OCR are ready. To check from a browser, open
http://127.0.0.1:8000/api/v1/ai/status while the API is running.

Optional: a GitHub token with no scopes raises the limit for reading public repositories from
60 to 5,000 requests an hour. Put it in `backend\.env` as `GITHUB_TOKEN=`.

## What runs where

| Service | Address | Started by |
|---|---|---|
| Frontend | <http://localhost:5173> | `npm run dev` in `frontend` |
| API | <http://127.0.0.1:8000/api/v1> | `uvicorn` in `backend` |
| Supabase API / Postgres / Studio | 54321 / 54322 / 54323 | `supabase start` |
| Ollama | 11434 | Ollama tray app |
| Sandbox runner | 8100 | Added in Part 3 |

## Job market (live vacancies)

The student **Job market** page (`/student/jobs`) shows live vacancies from the licensed
[Adzuna](https://developer.adzuna.com) jobs API. HI Skill never scrapes job sites. Listings are
fetched on request through the backend, labelled and linked to Adzuna, and never stored.

1. Register at https://developer.adzuna.com and copy your **App ID** and **App key**.
2. Add them to `backend/.env` (never to `frontend/`):

   ```
   ADZUNA_APP_ID=your-app-id
   ADZUNA_APP_KEY=your-app-key
   ADZUNA_COUNTRY=in
   ```

3. Restart the API. Without the keys the page says the market isn't connected and still shows
   jobs posted on HI Skill.

Adzuna's free keys cover personal and academic job search. Commercial use needs a licence from
Adzuna. Only search words, place and filters are sent to Adzuna, never student data.
