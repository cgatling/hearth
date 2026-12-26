#!/usr/bin/env bash
set -euo pipefail

# Load nvm if installed so non-interactive shells pick up Node 26
if [ -s "${HOME}/.nvm/nvm.sh" ]; then
  # shellcheck disable=SC1091
  source "${HOME}/.nvm/nvm.sh"
  if [ -f ".nvmrc" ]; then
    nvm use >/dev/null 2>&1 || true
  fi
fi

echo "==> Checking Node.js..."
if ! command -v node >/dev/null 2>&1; then
  echo "ERROR: Node.js is not installed. Please install Node.js 26 (see .nvmrc) and re-run."
  exit 1
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [ "${NODE_MAJOR}" != "26" ]; then
  echo "ERROR: Found Node.js $(node -v), but Hearth requires Node.js 26 (see .nvmrc)."
  echo "       If using nvm, run: nvm install 26 && nvm use 26"
  exit 1
fi
echo "    OK: Node.js $(node -v)"

echo "==> Checking Yarn..."
if ! command -v yarn >/dev/null 2>&1; then
  echo "ERROR: Yarn is not installed. Install it with: npm install -g yarn@1.22.22"
  exit 1
fi

YARN_VERSION="$(yarn --version)"
YARN_MAJOR="${YARN_VERSION%%.*}"
if [ "${YARN_MAJOR}" != "1" ]; then
  echo "ERROR: Found Yarn ${YARN_VERSION}, but Hearth uses Yarn 1.22.22 (yarn.lock v1)."
  echo "       Install it with: npm install -g yarn@1.22.22"
  exit 1
fi
echo "    OK: Yarn ${YARN_VERSION}"

echo "==> Checking .env.local..."
if [ -f ".env.local" ]; then
  echo "    OK: .env.local already exists (leaving it untouched)."
else
  cp .env.example .env.local
  echo "    Created .env.local from .env.example (Demo Mode ready, zero secrets needed)."
fi

echo "==> Installing project dependencies (yarn install --frozen-lockfile)..."
yarn install --frozen-lockfile

echo ""
echo "Setup complete! Start Hearth with:"
echo "    yarn dev"
echo "Then open http://localhost:3000"
