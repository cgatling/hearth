# Hearth — Technical Handoff & Options Guide

> **For both of you:** Hearth is a shared household hub that connects **both Gmail accounts**, automatically pulls out important house and event emails (bills, contractor quotes, deliveries, insurance, invites), and turns them into one shared dashboard, task list, calendar, and proactive brief. It already includes a zero-config **Interactive Demo Mode** so you can click through everything before setting up any API keys.

---

## 1. Original Web App Options & Decisions Made

When scoping Hearth, these were the original product and architecture choices offered—and what is currently built versus alternatives you can still switch to later:

| Decision Area | Built Now (Selected Default) | Alternative Options Considered |
| :--- | :--- | :--- |
| **App Format** | **Full-stack web app** (ready to deploy, with built-in Interactive Demo Mode to preview immediately) | • Interactive UI prototype only<br>• Self-hosted-only app (Docker + local DB) |
| **Email Ingestion** | **Direct dual-Gmail OAuth 2.0 sign-in** for both spouses (read-only) | • Sync only specific Gmail labels (e.g., `"House"` or `"Events"`) — *note: optional per-account label filters are also built into Settings!*<br>• Forward emails to a dedicated household email address<br>• Support other providers (Outlook, iCloud, IMAP) |
| **Email Triage & Extraction** | **Automatic AI triage** that categorizes emails and extracts tasks & event dates for review | • Gmail labels/rules to choose which emails come in + AI extraction<br>• Rule-based only (labels, senders, keywords — no AI processing) — *note: a deterministic `smart-rules` engine is already built in as the zero-API-key fallback!* |
| **Core Features Included** | • **Shared task list** with assignees (Partner 1 / Partner 2 / Either) & due dates<br>• **Upcoming events timeline & monthly calendar view**<br>• **House categories** (Bills, Maintenance/Contractors, Deliveries, Insurance)<br>• **Daily or weekly reminders** digest & preview | • Scanning a few recent emails from live Gmail first to customize categories |

---

## 2. Quick Start (Try It Locally in 60 Seconds)

```bash
unzip hearth-handoff-bundle.zip
cd hearth
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`. No Google credentials or API keys are needed to explore Demo Mode—Hearth automatically initializes a local SQLite database at `./data/hearth.db` with realistic sample emails, tasks, events, automation logs, and nudges.

You can also open **`hearth_preview.html`** directly in any browser for an instant standalone walkthrough without running Node.js.

---

## 3. What’s Already Built & Verified

**Stack:** Next.js 16 (App Router, Turbopack) · React 19 · TypeScript · Vanilla CSS (Google AI / Material 3 light aesthetic) · libSQL/SQLite (`@libsql/client`) · Zod · Lucide Icons

**Verification Status:** `npm run lint` passes (`0 errors`, 2 minor warnings), `npm run build` compiles all 17 routes cleanly, and SSR + API smoke tests pass for household state, sync, manual AI triage, task CRUD, digest generation, cron sync, Pub/Sub webhook ingestion, and nudge dismissal/reset.

### Core Modules
| Feature | Key Files | What It Does |
| :--- | :--- | :--- |
| **Dual Gmail OAuth 2.0** | `src/lib/gmail.ts`, `src/lib/crypto.ts`, `src/app/api/auth/google/*`, `src/app/api/auth/disconnect/route.ts` | Separate OAuth slots for both spouses (`gmail.readonly` scope), CSRF `state` cookie, optional Gmail label filters, automatic token refresh, AES-256-GCM encryption at rest. |
| **AI Email Triage Engine** | `src/lib/triage.ts`, `src/app/api/triage/*` | Uses **Gemini** (`GEMINI_API_KEY`) or **OpenAI** (`OPENAI_API_KEY`), with a built-in deterministic **smart-rules** fallback (zero external data leaves the server when API keys are omitted). Extracts amounts, due dates, tracking numbers, policy numbers, locations, proposed tasks, and proposed events. |
| **Proactive Background Engine** | `src/lib/sync-engine.ts`, `src/lib/nudges.ts`, `src/app/api/automation/route.ts`, `src/app/api/cron/sync/route.ts`, `src/app/api/webhooks/gmail/route.ts`, `src/instrumentation.ts` | Shared runner for manual sync, scheduled cron sweeps, real-time Google Cloud Pub/Sub push webhooks, and an optional in-process self-hosted worker. Detects paused autopay, unconfirmed contractor quotes, insurance discount deadlines, delivery coverage, and backlog nudges. Logs every run to `automation_runs`. |
| **Database & Persistence** | `src/lib/db.ts` | Zero-config local SQLite (`./data/hearth.db`) locally, or cloud **Turso** (`DATABASE_URL=libsql://...` + `DATABASE_AUTH_TOKEN`) with zero code changes. |
| **Shared Tasks, Events & Binder** | `src/app/api/tasks/*`, `src/app/api/events/*`, `src/components/*` | Shared task list with assignee cycling (`Partner A` / `Partner B` / `Either`), monthly calendar + timeline, and dedicated House Binder tabs (`Bills`, `Maintenance`, `Deliveries`, `Insurance`). |
| **Digest Reminders** | `src/lib/digest.ts`, `src/app/api/reminders/*`, `src/app/api/cron/digest/route.ts` | Configurable daily/weekly brief with live preview, Resend email delivery (`RESEND_API_KEY`), and pre-digest background inbox sweep. |
| **Deployment Configs** | `Dockerfile`, `docker-compose.yml`, `vercel.json`, `.env.example` | Ready for self-hosted Docker or Vercel + Turso deployment. |

---

## 4. API Routes Overview (17 Total)

- `GET /` — Server-rendered workspace (`?tab=` and OAuth callback notices)
- `GET / PATCH /api/household` — Household profile, spouse names/emails, demo mode, auto-approve threshold
- `GET /api/auth/google?role=partner_a|partner_b` — Starts Google OAuth 2.0 flow
- `GET /api/auth/google/callback` — Exchanges code, encrypts & persists tokens
- `POST /api/auth/disconnect` — Disconnect account, re-enable demo mode, or save Gmail label filter
- `POST /api/sync` — Manual sync & triage across both connected accounts
- `POST /api/triage` — Run AI triage on any pasted/submitted email text
- `PATCH /api/triage/[id]` — Approve (creating selected tasks/events), dismiss, or restore triaged email
- `GET / POST /api/tasks` · `PATCH / DELETE /api/tasks/[id]` — Shared task CRUD
- `GET / POST /api/events` · `PATCH / DELETE /api/events/[id]` — Shared event CRUD
- `GET / PATCH /api/reminders` · `POST /api/reminders/send-digest` — Digest schedule, preview & send
- `GET / PATCH / POST /api/automation` — Automation toggles, nudge dismiss/reset, watch renewal, `simulate_push`
- `GET /api/cron/sync` — Scheduled background inbox sweep (`Authorization: Bearer $CRON_SECRET`)
- `GET /api/cron/digest` — Pre-syncs inboxes and dispatches scheduled daily/weekly digest
- `POST /api/webhooks/gmail` — Google Cloud Pub/Sub push webhook receiver (`?token=$GMAIL_WEBHOOK_TOKEN`)

---

## 5. Deployment Options (Privacy & Operations Matrix)

| Option | Where Data Lives | Background Runs | Effort | Cost |
| :--- | :--- | :--- | :--- | :--- |
| **A. Self-Hosted (Docker + Tailscale)** ⭐ *Highest privacy* | On your own Mini PC / NAS / Raspberry Pi (`./data/hearth.db`) | Built-in worker (`ENABLE_BACKGROUND_WORKER=true`) every 15m | Medium | \$0 (existing hardware) |
| **B. Vercel + Turso (`libsql://`)** ⭐ *Easiest setup* | Turso cloud SQLite (encrypted at rest) | `vercel.json` Cron + Pub/Sub webhook | Low | \$0–\$20/mo |
| **C. Single Private VPS / PaaS (Fly.io, Railway, Render)** | Persistent encrypted volume on one isolated server | Built-in worker *or* cron + Pub/Sub webhook | Low–Medium | ~\$5–\$7/mo |

### Notes by Option
- **Option A (Docker + Tailscale):** Best if you don't want household email metadata on third-party servers. Run `docker compose up -d` with `ENABLE_BACKGROUND_WORKER="true"` and expose only to your two devices over **Tailscale** (no open router ports, no public URL). If you also want instant Pub/Sub webhooks instead of 15-minute sweeps, expose only `/api/webhooks/gmail` via Cloudflare Tunnel or Tailscale Funnel.
- **Option B (Vercel + Turso):** Easiest cloud option and supports HTTPS Pub/Sub webhooks cleanly. **Caveat:** Vercel Hobby tier limits cron jobs to once per day—for 15-minute sweeps on Hobby, trigger `GET /api/cron/sync` with `Authorization: Bearer $CRON_SECRET` from GitHub Actions or cron-job.org (or upgrade to Pro).
- **Option C (Fly.io / Railway / Render):** One persistent Docker container with an attached volume for SQLite, HTTPS out of the box, and `ENABLE_BACKGROUND_WORKER="true"`—no separate database service required.

---

## 6. Mobile App Options for Two Google Pixels (Android)

Because both phones are **Pixels (Android)**, you can install privately without public Play Store review. **Important:** Keep the secure backend server running in all three options—Android's Doze battery optimization throttles on-device background polling, whereas keeping Gmail tokens and background sync on the server ensures 24/7 reliability and keeps both phones perfectly in sync.

| Path | Experience on Pixel | Effort | Native Capabilities | Cost |
| :--- | :--- | :--- | :--- | :--- |
| **1. Installable PWA + Web Push** ⭐ *Recommended first* | Fullscreen app in Pixel app drawer, custom icon, bottom nav, native push notifications via Chrome | **Fast** (upgrade this Next.js app directly) | `manifest.webmanifest`, service worker, VAPID Web Push even when closed | \$0 |
| **2. Capacitor Android `.apk`** | Sideloaded real `.apk` wrapping Hearth's existing UI | **Fast–Medium** | Biometric unlock (fingerprint/face), Android Share Sheet, native FCM push with *Approve / Assign* action buttons | \$0 (sideload) |
| **3. Native Kotlin + Jetpack Compose** | Pure Pixel Material 3 Dynamic Color app calling Hearth's REST APIs | **Higher** (new Android Studio client) | Glance home-screen widgets, wallpaper-matched Material You, swipe gestures, FCM push | \$0 (sideload) or \$25 one-time (Play Internal Testing) |

**Recommended Rollout:** Start with **Option 1 (PWA + bottom nav + Web Push)** + the auth gate below so both of you can use it on your Pixels immediately, then decide later if you want to wrap it in Capacitor or build a native Kotlin widget/client against the same REST APIs.

---

## 7. Security Checklist (Important Before Going Live!)

### **Critical Gap to Fix Before Public Hosting**
- Hearth currently has **no user login gate** restricting access to the web UI or `/api/*` routes (it was built for instant local/Demo Mode).
- **Before putting it on any public URL**, either:
  1. Put it behind **Tailscale** (home server) or **Cloudflare Access** (cloud) allowlisted strictly to your two email addresses, **OR**
  2. Add Next.js session middleware + Google Sign-In allowlisted strictly to `partnerAEmail` and `partnerBEmail`.

### Already Built In
- **AES-256-GCM encryption** for stored Gmail OAuth access and refresh tokens (`src/lib/crypto.ts`).
- **Least-privilege scope:** `gmail.readonly` only—cannot send, modify, or delete emails.
- **CSRF `state` cookie** on the Google OAuth flow.
- **Secret-gated automation routes:** `CRON_SECRET` Bearer auth on `/api/cron/*`, optional `?token=$GMAIL_WEBHOOK_TOKEN` on `/api/webhooks/gmail`.
- **Zod validation** on API payloads and zero secrets sent to the browser.
- **Minimal storage:** Stores short snippets (`160–1200` chars) and structured metadata rather than full raw MIME emails or attachments.

### Production Hardening Steps
1. **Generate fresh random secrets** (`openssl rand -hex 32`) for:
   - `TOKEN_ENCRYPTION_KEY`
   - `CRON_SECRET`
   - `GMAIL_WEBHOOK_TOKEN`
2. **Google Cloud OAuth Setup:**
   - Enable **Gmail API** in Google Cloud Console.
   - Add authorized redirect URI: `https://<your-domain>/api/auth/google/callback` (and `http://localhost:3000/api/auth/google/callback` for local testing).
   - Add **both** Gmail addresses as Test Users.
   - **7-day token caveat:** While an OAuth app is in **Testing** mode, Google expires refresh tokens every **7 days**. For uninterrupted background syncing, either use an **Internal** Workspace app (if on Google Workspace) or complete personal verification.
3. **AI Data Privacy:**
   - **Maximum privacy:** Leave `GEMINI_API_KEY` and `OPENAI_API_KEY` blank to run the built-in local `smart-rules` extractor (or swap in a local **Ollama** endpoint).
   - **Cloud AI with privacy:** Use a **paid API tier** (paid Gemini API / OpenAI API), which does not train models on API payloads.
4. **Encrypted Backups:**
   - Home server: enable LUKS/FileVault + encrypted nightly backups of `./data/hearth.db`.
   - Cloud: enable Turso/volume encryption at rest.

---

## 8. Real-Time Gmail Push (Optional Upgrade)
The webhook endpoint (`POST /api/webhooks/gmail`) is already implemented. To wire up real Google Cloud Pub/Sub:
1. Create a Pub/Sub topic (e.g. `projects/<your-project>/topics/gmail-push`).
2. Grant `gmail-api-push@system.gserviceaccount.com` the **Pub/Sub Publisher** role on that topic.
3. Create a Push Subscription pointing to `https://<your-domain>/api/webhooks/gmail?token=<GMAIL_WEBHOOK_TOKEN>`.
4. Call Gmail `users.watch()` on both accounts (renewing every 7 days via cron).
5. Set `GMAIL_PUBSUB_TOPIC` in your environment.
