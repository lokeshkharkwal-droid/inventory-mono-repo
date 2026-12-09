#!/usr/bin/env bash
# Pull latest main, install deps, run backend migrations, build, restart pm2.
#
# Usage:
#   ./scripts/deploy.sh
#
# Optional env overrides:
#   BRANCH=main ./scripts/deploy.sh        # branch to deploy (default: main)
#   SKIP_INSTALL=1 ./scripts/deploy.sh     # skip `pnpm install`
#   Any rebuild.sh option also works here (HEAP_MB, VITE_BASE_PATH,
#   KEEP_RUNNING, SKIP_MIGRATIONS) since this script hands off to it.
#
# Migrations, Prisma generate, backend/frontend builds and the pm2 restart are
# done by scripts/rebuild.sh (low-memory, sequential, auto-restarts on failure).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

BRANCH="${BRANCH:-main}"

log() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31m%s\033[0m\n' "$*" >&2; exit 1; }

# Refuse to run over local edits so a pull can't clobber or conflict with them.
if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
  git status --short
  die "Working tree has uncommitted changes. Commit or stash them first."
fi

log "Fetching origin"
git fetch origin --prune

CURRENT="$(git rev-parse --abbrev-ref HEAD)"
if [[ "$CURRENT" != "$BRANCH" ]]; then
  log "Switching from '$CURRENT' to '$BRANCH'"
  git checkout "$BRANCH"
fi

BEFORE="$(git rev-parse HEAD)"
log "Pulling origin/$BRANCH (fast-forward only)"
git pull --ff-only origin "$BRANCH"
AFTER="$(git rev-parse HEAD)"

if [[ "$BEFORE" == "$AFTER" ]]; then
  log "Already up to date at ${AFTER:0:7}"
else
  log "Updated ${BEFORE:0:7} -> ${AFTER:0:7}"
  git --no-pager log --oneline "$BEFORE..$AFTER" | head -20
fi

if [[ "${SKIP_INSTALL:-0}" != "1" ]]; then
  log "Installing dependencies"
  pnpm install --frozen-lockfile
fi

# Migrations + prisma generate + builds + pm2 restart.
exec "$ROOT/scripts/rebuild.sh"
