#!/usr/bin/env bash
# Apply supabase/migrations/*.sql in order. Requires DATABASE_URL and psql.
set -euo pipefail
: "${DATABASE_URL:?Set DATABASE_URL first}"
DIR="$(cd "$(dirname "$0")/../supabase/migrations" && pwd)"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -c \
  "create table if not exists public.schema_migrations (version text primary key, applied_at timestamptz not null default now());"

for f in "$DIR"/*.sql; do
  v="$(basename "$f")"
  done_already="$(psql "$DATABASE_URL" -tAc "select 1 from public.schema_migrations where version = '$v'")"
  if [ "$done_already" = "1" ]; then
    echo "skip  $v"
    continue
  fi
  echo "apply $v"
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q --single-transaction \
    -f "$f" \
    -c "insert into public.schema_migrations (version) values ('$v');"
done
echo "Migrations up to date."
