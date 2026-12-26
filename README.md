# Hearth — Shared Household Email, Tasks & Events Hub

A full-stack Next.js web application that lets **both spouses connect their Gmail accounts**, automatically triages important house and event emails using AI, and organizes everything into a shared dashboard, task list, calendar, house binder, and daily/weekly reminder digest.

## Key Features

- **Dual Gmail OAuth 2.0 Connection**: Connect both Partner 1 and Partner 2's Gmail accounts directly (`gmail.readonly` scope) with AES-256-GCM encrypted token storage and automatic refresh. Optional per-account Gmail label filtering.
- **Interactive Demo Mode**: Runs out-of-the-box with zero API keys so you can test inbox sync, AI extraction, task assignment, calendar views, house categories, and digest previews immediately.
- **Automatic AI Triage Queue**: Powered by **Google Gemini** (`GEMINI_API_KEY`) or **OpenAI** (`OPENAI_API_KEY`), with a built-in deterministic smart-rules extractor fallback. Categorizes emails (`Bills`, `Maintenance`, `Deliveries`, `Insurance`, `Events`), pulls amounts/dates/tracking/policy numbers, and proposes editable tasks & events for one-click approval.
- **Shared Task List**: Assign tasks to either spouse or "Either", filter by owner/category/status, track priorities and due dates, and see which spouse's Gmail an item originated from.
- **Events Timeline & Monthly Calendar**: Interactive monthly calendar with task deadline dots and event chips, selected-day agenda, and chronological timeline.
- **House Categories Binder**: Dedicated tabs for **Bills & Utilities**, **Maintenance & Contractors**, **Deliveries & Orders**, and **Insurance & Home Docs**.
- **Daily & Weekly Reminders**: Configurable schedule, recipient toggles, live formatted digest preview, Resend email delivery (`RESEND_API_KEY`), and a Vercel Cron endpoint (`/api/cron/digest`).

## Quick Start (Local)

```bash
yarn install
cp .env.example .env.local
yarn dev
```

Open `http://localhost:3000` — Hearth starts with a local SQLite database (`./data/hearth.db`) pre-loaded with realistic Demo Mode household data.

## Connecting Both Real Gmail Accounts

1. Go to [Google Cloud Console](https://console.cloud.google.com/) and create a project.
2. Enable the **Gmail API**.
3. Configure the **OAuth Consent Screen** (External, Testing mode) and add **both of your Gmail addresses** as Test Users.
4. Create **OAuth 2.0 Client ID** (Web application) with Authorized Redirect URI:
   - Local: `http://localhost:3000/api/auth/google/callback`
   - Production: `https://your-domain.vercel.app/api/auth/google/callback`
5. Add `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and a random `TOKEN_ENCRYPTION_KEY` to `.env.local` (and optionally `GEMINI_API_KEY` + `RESEND_API_KEY`).
6. Open **Accounts & Reminders** in Hearth and click **Connect Google Account** for both Partner 1 and Partner 2.

## Deploying to Vercel + Turso (Free Tier Friendly)

1. Create a free database at [Turso](https://turso.tech/) and copy `DATABASE_URL` (`libsql://...`) and `DATABASE_AUTH_TOKEN`.
2. Push this repo to GitHub and import into [Vercel](https://vercel.com/).
3. Add environment variables from `.env.example` in Vercel Project Settings.
4. `vercel.json` automatically enables the daily `/api/cron/digest` schedule and the 15-minute `/api/cron/sync` background sweep. (On Vercel Hobby tier, cron runs daily; for 15-minute polling on Hobby, trigger `/api/cron/sync` with a free external cron such as GitHub Actions or cron-job.org using `Authorization: Bearer $CRON_SECRET`.)

## Running Proactively in the Background (3 Options)

Hearth supports three ways to stay proactive without either spouse opening the app:

1. **Scheduled Background Sweep (`/api/cron/sync`)**: Polls both Gmail accounts every 15 minutes, runs AI triage, auto-approves high-confidence routine emails (when enabled), recomputes proactive nudges, and writes to the Background Activity Log.
2. **Real-Time Gmail Push (`/api/webhooks/gmail`)**: Connect a Google Cloud Pub/Sub topic via Gmail `users.watch()` so important bills, quotes, and deliveries trigger AI triage within seconds.
3. **Self-Hosted Worker (`src/instrumentation.ts`)**: For Docker or home-server deployments, set `ENABLE_BACKGROUND_WORKER="true"` in `.env.local` to run the background sweep loop directly inside Next.js.

In addition, `/api/cron/digest` automatically runs a fresh inbox sweep right before sending the morning or weekly email brief.

## Collaborating with Antigravity (Partner Quick-Start)

You don't need real API keys or live Gmail credentials to work on features—**Demo Mode** runs completely locally with its own SQLite database.

### Easiest Way to Get Started (Mac or Remote)
1. Install Antigravity and sign in to GitHub.
2. Download or clone this repo (`https://github.com/cgatling/hearth.git`) and open the folder in Antigravity.
   - **Working remotely?** Open the repo in a Dev Container / GitHub Codespace — [`.devcontainer/devcontainer.json`](.devcontainer/devcontainer.json) pre-installs Node 26, Yarn 1.22, dependencies, and `.env.local` automatically and forwards port `3000`.
3. In Antigravity chat, say:
   > **"Set up Hearth for me"**

This triggers the workspace [`hearth-setup`](.agents/skills/hearth-setup/SKILL.md) skill, which checks Node 26 & Yarn 1.22, sets up `.env.local` in Demo Mode, installs dependencies, starts the app, and tells you where to open it.

<details>
<summary>Manual Setup (if you prefer running commands yourself)</summary>

1. Install [Git](https://git-scm.com/), [Node.js](https://nodejs.org/) **26** (matching `.nvmrc` / `package.json`), and **Yarn 1.22** (`npm install -g yarn@1.22.22`).
2. Clone and enter the repo:
   ```bash
   git clone https://github.com/cgatling/hearth.git
   cd hearth
   ```
   *(If you use `nvm` or `fnm`, run `nvm use` to switch to Node 26 automatically.)*
3. Run the setup helper and start the dev server:
   ```bash
   bash .agents/skills/hearth-setup/scripts/setup.sh
   yarn dev
   ```
   Open `http://localhost:3000`.

</details>

### Safe Workflow & Starter Prompts
`AGENTS.md` automatically guides Antigravity to work on a new branch, protect secrets/database files, and run checks before finishing. Try prompts like:
- *"Pull the latest `main`, create a new branch, and let's work on the Home Projects list from `TODO.md`."*
- *"Start the local dev server so I can check how this looks in the browser."*
- *"Explain what we changed in plain English, run lint and build, push our branch, and help me open a PR."*

Review and merge PRs into `main` on GitHub so live household data is never affected by experiments.
