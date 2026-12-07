#!/usr/bin/env bash
# Runs on Vercel: apply pending DB migrations to production, then build.
# Preview deploys skip migrations unless they have their own database
# (e.g. a Neon branch per preview), so they never change the production schema.
set -euo pipefail

if [[ "${VERCEL_ENV:-}" == "production" || "${MIGRATE_ON_BUILD:-}" == "1" ]]; then
  if [[ -n "${DATABASE_URL:-}" ]]; then
    echo "Applying database migrations…"
    npx drizzle-kit migrate
  else
    echo "DATABASE_URL not set; skipping migrations."
  fi
fi

next build
