#!/usr/bin/env bash
# Load supabase/seed/*.sql in order. Seeds are idempotent.
set -euo pipefail
: "${DATABASE_URL:?Set DATABASE_URL first}"
DIR="$(cd "$(dirname "$0")/../supabase/seed" && pwd)"
for f in "$DIR"/*.sql; do
  echo "seed  $(basename "$f")"
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q --single-transaction -f "$f"
done
echo "Seed complete."
