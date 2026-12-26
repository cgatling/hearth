<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Hearth Collaboration & Safety Rules

This repo is actively developed by two partners—one is **not** a software engineer and primarily uses Antigravity to make changes. Keep explanations clear, practical, and free of unnecessary jargon.

### Git & Safety Guardrails
- **Always work on a new branch** before making code changes (never commit or push directly to `main`). When done, offer to push the branch and open a Pull Request for review.
- **Never read, print, modify, or commit `.env.local` or `./data/`** (these contain secrets, OAuth tokens, and live household data). Use `.env.example` as the reference for env vars.
- **Ask before changing security-sensitive code:** OAuth scopes/flows (`src/lib/gmail.ts`, `src/app/api/auth/*`), token encryption (`src/lib/crypto.ts`), auth opt-outs (`src/lib/auth-routes.json`), cron/webhook auth, or destructive database migrations.
- **API route auth is default-deny:** Wrap every new Route Handler export in `withAuth(...)` from `@/lib/session` (enforced by `src/proxy.ts` and `yarn check:auth`). Only add routes to `src/lib/auth-routes.json` when intentionally opting out.
- **Keep database changes additive:** Use `CREATE TABLE IF NOT EXISTS` (and safe migrations) in `src/lib/db.ts` so neither partner's local `./data/hearth.db` breaks when pulling updates.

### Project Map & Conventions
- **Roadmap:** See `TODO.md` for planned features and current priorities.
- **Zero-secret local development:** Leaving API keys blank in `.env.local` runs **Demo Mode** automatically with a local SQLite database (`./data/hearth.db`) and the built-in `smart-rules` triage fallback.
- **Stack:** Next.js 16.5.1 (App Router) · React 19 · TypeScript · Vanilla CSS (`src/app/globals.css`) · libSQL/SQLite (`@libsql/client`) · Zod · Lucide Icons · Node 26 · Yarn 1 (`yarn.lock` — do not use `npm install` or commit `package-lock.json`).
- **Key directories:**
  - `src/app/api/*` — Route Handlers (REST API, OAuth, cron, webhooks)
  - `src/components/*` — Feature views (`OverviewView`, `TriageView`, `TasksView`, `EventsView`, `CategoriesView`, `AutomationsView`, `SettingsView`, shell in `HearthApp.tsx`)
  - `src/lib/*` — Database (`db.ts`), Gmail OAuth/API (`gmail.ts`), crypto (`crypto.ts`), AI triage (`triage.ts`), sync runner (`sync-engine.ts`), nudges (`nudges.ts`), digest (`digest.ts`)
- **Fonts & OAuth navigation:** Fonts use `next/font/google` in `src/app/layout.tsx` (CSS variables wired into `src/app/globals.css`). Full-page `window.location.assign()` in `SettingsView.tsx` is intentional for `/api/auth/google` (cookie + 302 redirect).

### Before Finishing Any Change
1. Run `yarn check:auth`, `yarn lint`, and `yarn build` and fix any errors introduced.
2. Summarize what changed in plain English, including how to test it in the browser.
3. Remind the user to open a PR rather than merging directly to `main`.
