# Hearth — Project TODO

## 1. Local Setup & Live Accounts
- [x] Set up Google Cloud Console project & enable Gmail API
- [x] Configure OAuth 2.0 flow and connect first Gmail account
- [x] Generate real random secrets in `.env.local` (`TOKEN_ENCRYPTION_KEY`, `CRON_SECRET`, `GMAIL_WEBHOOK_TOKEN` via `openssl rand -hex 32`)
- [ ] Update Household Profile on **Accounts & Reminders** (save once to sync the disconnected slot after the fix in `src/app/api/household/route.ts`)
- [ ] Connect second Gmail account (Partner 2)
- [ ] Add `GEMINI_API_KEY` to `.env.local` (enable paid tier if sending real household emails, or leave blank for local `smart-rules`)
- [ ] Run a live inbox sync and verify AI triage creates accurate tasks & events

## 2. Code Fixes & Improvements
- [ ] Run `npm run lint` and `npm run build` after changes (verify `src/app/api/household/route.ts` edit)
- [ ] Log/surface Gemini API errors in `src/lib/triage.ts` instead of silently falling back to `smart-rules`
- [ ] Update `src/lib/sync-engine.ts` so `last_synced_at` isn't updated for unused `demo` accounts
- [ ] Verify whether `GEMINI_MODEL` (`gemini-2.5-flash` default) works with the new API key
- [ ] Commit local changes (`.gitignore` already excludes `.env.local` and DB files — double-check before committing)

## 3. Security & Privacy (Before Public Hosting)
- [ ] Add an auth gate restricting the UI and `/api/*` routes to the two partner emails (or put behind Tailscale / Cloudflare Access)
- [ ] Resolve the 7-day OAuth refresh token expiry in Testing mode (Google Workspace Internal app, or publish/verify the OAuth app)
- [ ] Set up encrypted backups for `./data/hearth.db` (or Turso encryption at rest if using cloud DB)

## 4. Deployment & Automation
- [ ] Pick hosting option:
  - **A.** Self-hosted Docker + Tailscale (highest privacy)
  - **B.** Vercel + Turso (`libsql://`) (easiest cloud setup)
  - **C.** Single private VPS / PaaS (Fly.io, Railway, Render)
- [ ] Add production OAuth redirect URI (`https://<your-domain>/api/auth/google/callback`) in Google Cloud Console
- [ ] Configure background sweeps (`ENABLE_BACKGROUND_WORKER="true"`, Vercel Cron, or external cron calling `/api/cron/sync` with `Bearer $CRON_SECRET`)
- [ ] Configure Resend (`RESEND_API_KEY`, `DIGEST_FROM_EMAIL`) for daily/weekly email digests

## 5. Planned Features
- [ ] **Google Calendar Integration:** Add Google Calendar API + OAuth scope in GCP, and sync Hearth events with a real shared Google Calendar (two-way or read/write)
- [ ] **Travel Planner Section:** Dedicated tab/view for upcoming trips, itineraries, flight/hotel confirmations (including Gmail AI triage extraction), and packing/prep checklists
- [ ] **Home Projects List:** Dedicated view for planned & active home projects (status, budget/estimates, priority, notes, and linked tasks/contractor emails)
- [ ] **Pixel Mobile App (PWA):** Build installable PWA (`manifest.webmanifest`, service worker, mobile bottom nav, and VAPID Web Push notifications)

## 6. Optional Enhancements
- [ ] **Real-time Gmail Push (Pub/Sub):** Wire up actual Gmail `users.watch()` calls in `src/app/api/automation/route.ts` (currently `renew_watch` only updates `watch_expires_at` in SQLite), create Pub/Sub topic + push subscription to `/api/webhooks/gmail?token=...`, and set `GMAIL_PUBSUB_TOPIC`
- [ ] **Gmail Label Filters:** Configure optional per-account label filters (e.g., `House`) if you don't want to scan the whole primary inbox
