#!/usr/bin/env bash
# Apply database migrations (deploy.sh runs this). Run as the hyalotech user:
#   bash /opt/hyalotech/src/deploy/migrate.sh                 apply waiting files
#   bash /opt/hyalotech/src/deploy/migrate.sh --status        list, change nothing
#   bash /opt/hyalotech/src/deploy/migrate.sh --baseline 0024_reports.sql
# Reads /etc/hyalotech/db.env. When DB_SSH_TARGET is set, the database is on
# another server: an SSH tunnel is opened for this run only and closed after.
set -euo pipefail

SRC=/opt/hyalotech/src
DB_ENV=/etc/hyalotech/db.env
if [ ! -r "$DB_ENV" ]; then
  echo "Missing $DB_ENV, so the database migrations cannot run." >&2
  echo "Create it from $SRC/deploy/db.env.example (see docs/deployment.md, section 8)." >&2
  exit 1
fi
set -a
# shellcheck disable=SC1090
. "$DB_ENV"
set +a

cd "$SRC/supabase"
[ -d node_modules/pg ] || npm ci --omit=dev --no-audit --no-fund

if [ -n "${DB_SSH_TARGET:-}" ]; then
  SOCK="$(mktemp -u /tmp/hyalotech-db-tunnel.XXXXXX)"
  ssh -f -N -M -S "$SOCK" -o BatchMode=yes -o ExitOnForwardFailure=yes \
    -L "127.0.0.1:${DB_LOCAL_PORT:-15432}:127.0.0.1:${DB_REMOTE_PORT:?Set DB_REMOTE_PORT in $DB_ENV}" "$DB_SSH_TARGET"
  trap 'ssh -S "$SOCK" -O exit "$DB_SSH_TARGET" 2>/dev/null || true' EXIT
fi

node scripts/db.mjs migrate "$@"
