#!/usr/bin/env bash
# Load supabase/seed/*.sql in order. Seeds are idempotent.
# Add --demo to also load supabase/seed/demo/*.sql (never in production).
set -euo pipefail
: "${DATABASE_URL:?Set DATABASE_URL first}"
DIR="$(cd "$(dirname "$0")/../supabase/seed" && pwd)"
FILES=("$DIR"/*.sql)
if [ "${1:-}" = "--demo" ]; then FILES+=("$DIR"/demo/*.sql); fi
for f in "${FILES[@]}"; do
  echo "seed  $(basename "$f")"
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q --single-transaction -f "$f"
done
echo "Seed complete."
