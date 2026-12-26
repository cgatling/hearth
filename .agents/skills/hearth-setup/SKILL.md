---
name: hearth-setup
description: >-
  Walks a new contributor (especially a non-engineer on macOS or a remote
  machine) through first-time local setup of Hearth in Demo Mode. Use this skill
  when the user asks to set up Hearth, get started, install dependencies, fix
  their local environment, or run Hearth for the first time.
---

# Hearth First-Time Setup

Help the user get Hearth running locally in **Demo Mode** with plain-English
explanations at every step. Do **not** ask them to configure Google OAuth,
Gemini API keys, or Resend—Demo Mode works out of the box with zero secrets.

## Steps

1. **Check the environment first (read-only)**
   - Run `uname -s`, check whether `git`, `node`, `nvm` (at `~/.nvm/nvm.sh`),
     `brew` (on macOS), and `yarn` are available, and print versions of any
     that exist.
   - Do **not** read or print `.env.local` or anything inside `./data/`.

2. **Install any missing prerequisites (ask before global installs)**
   - **Required:** Node.js **26** (matching `.nvmrc`) and **Yarn 1.22.22**
     (matching `package.json`).
   - If the user is on **macOS** and Node 26 is missing:
     - Ask permission briefly in plain English before installing global tools.
     - If `nvm` is already installed: run `nvm install 26 && nvm use 26`.
     - Otherwise recommend installing `nvm` or Node 26 via Homebrew
       (`brew install node@26` or the official installer at https://nodejs.org/).
   - If `yarn` is missing or not version `1.x`, ask permission and run:
     `npm install -g yarn@1.22.22`

3. **Run the project setup script**
   - Execute [setup.sh](./scripts/setup.sh) from the repo root:
     `bash .agents/skills/hearth-setup/scripts/setup.sh`
   - This safely verifies Node 26 + Yarn 1.x, copies `.env.example` to
     `.env.local` **only if it doesn't exist yet**, and runs
     `yarn install --frozen-lockfile`.
   - Never overwrite an existing `.env.local` or delete `./data/hearth.db`.

4. **Start the app and verify it loads**
   - Start `yarn dev` as a background/daemon process (wait until it reports
     `http://localhost:3000` is ready).
   - Tell the user in plain English to open `http://localhost:3000` (or, if
     working remotely, open the forwarded port `3000` link shown by their
     editor/Codespace).
   - Let them know it's running in **Demo Mode** with sample data so they can
     explore safely.

5. **Point them to next steps**
   - Mention they can look at `TODO.md` together and say something like:
     *"Create a new branch and let's work on the Home Projects list from `TODO.md`."*
   - Remind them you'll always keep changes on a new branch and open a PR for
     review instead of pushing directly to `main`.
