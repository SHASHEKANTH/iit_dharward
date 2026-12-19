# HI Skill

**Don't just claim your skills. Prove them.**

Repository: `iit_dharward`

An India-first skill verification and recruitment platform, in development. The frontend is a clickable React and TypeScript prototype of the flows in [DESIGN.md](./DESIGN.md). The backend is a FastAPI skeleton with a health check only. No product feature is connected to a backend yet.

| Folder | Contents |
|---|---|
| `frontend/` | React + TypeScript + Vite prototype |
| `backend/` | FastAPI app (Python 3.12) and tests |
| `supabase/` | Database migrations (not yet applied) |
| `docs/` | [Architecture](./docs/ARCHITECTURE.md), [database](./docs/DATABASE.md), [API](./docs/API.md), [setup](./docs/SETUP.md) |

## Run locally

Full Windows instructions, including the backend and the tools still to install, are in [docs/SETUP.md](./docs/SETUP.md). For the frontend alone, go to the `frontend` folder (`cd frontend`). With Node.js and npm installed, run `npm ci` once on a fresh checkout, then `npm run dev`. Open [HI Skill](http://localhost:5173/). The Vite server only listens on localhost. If a copy is already running on that port, use the open site. Run `npm run build` to type-check the app and create a production bundle.

## Try the demo

Use the same browser tab when switching roles. The example records and session changes belong to that tab.

- **Students** can start at [the sample report](http://localhost:5173/#/student/reports/python), inspect `loans.py`, request a review or try an exercise. Use the language selector for English, Hindi and Kannada question text. A new demo profile starts with a private project draft.
- **Applications** can be tested with [Junior Software Developer](http://localhost:5173/#/jobs/developer). Preview the materials, choose whether to include the Python summary and grant access for this opening.
- **Recruiters** can open [Recruiter sign in](http://localhost:5173/#/recruiter-login) with the assigned sample username `kaveri.hiring`. Choose two candidates to compare. Review an application for Kaveri Systems and change its stage, then return to [Applications](http://localhost:5173/#/student/applications) to see the update.
- **Administrators** can enter the separate [admin demo](http://localhost:5173/#/admin) to provision sample usernames, review disputes, moderate jobs, view local support messages and inspect the audit log.

## Demo boundaries

Only use fictional details. The app stores changes in browser session storage. **Sign out** leaves the current workspace and keeps the demo data available for the next role. **Reset demo** in the public footer clears that tab’s saved prototype changes.

The prototype simulates roles and review decisions. It does not authenticate users, upload files, send messages or contact employers. File selection records filenames only. Practice uses an example answer key and leaves viva responses unscored. The sample report illustrates provisional findings. No AI model, code execution service or production database is connected.
