#!/usr/bin/env bash
# Build and release the web app on the VPS. Run as the hyalotech user:
#   bash /opt/hyalotech/src/deploy/deploy.sh
# The running site keeps serving the previous release until the new build
# has succeeded; a failed build changes nothing.
set -euo pipefail

SRC=/opt/hyalotech/src
APP=/opt/hyalotech/app
ENV_FILE=/etc/hyalotech/web.env

cd "$SRC"
# Pull first, then restart this script so the pulled version of it runs.
if [ -z "${HYALOTECH_PULLED:-}" ]; then
  git pull --ff-only origin main
  HYALOTECH_PULLED=1 exec bash "$SRC/deploy/deploy.sh" "$@"
fi
echo "Deploying $(git log -1 --oneline)"

# NEXT_PUBLIC_* values are compiled into the browser bundle at build time.
set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a

# Database migrations run first, because the new code may need them. Only
# files not yet recorded in public.schema_migrations are applied, each in its
# own transaction. A failure stops the deploy here and the site is untouched.
# The database address lives in its own file so the running site never sees it.
DB_ENV=/etc/hyalotech/db.env
if [ ! -r "$DB_ENV" ]; then
  echo "Missing $DB_ENV, so the database migrations cannot run." >&2
  echo "Create it from $SRC/deploy/db.env.example (see docs/deployment.md, section 8)." >&2
  exit 1
fi
cd "$SRC/supabase"
npm ci --omit=dev --no-audit --no-fund
(
  set -a
  # shellcheck disable=SC1090
  . "$DB_ENV"
  set +a
  node scripts/db.mjs migrate
)

cd "$SRC/web"
npm ci --no-audit --no-fund
npm run build

# Standalone output does not include static assets or public/; copy them in.
rm -rf /opt/hyalotech/release.*
STAGE="$(mktemp -d /opt/hyalotech/release.XXXXXX)"
trap 'rm -rf "$STAGE"' ERR
cp -a .next/standalone/. "$STAGE/"
mkdir -p "$STAGE/.next"
cp -a .next/static "$STAGE/.next/static"
# public/ is not in git while it is empty
if [ -d public ]; then cp -a public "$STAGE/public"; fi

# Swap releases, keeping the previous one for a quick rollback.
rm -rf /opt/hyalotech/app.previous
if [ -d "$APP" ]; then mv "$APP" /opt/hyalotech/app.previous; fi
mv "$STAGE" "$APP"

sudo systemctl restart hyalotech-web
sleep 3
if curl -fsS -o /dev/null http://127.0.0.1:3000/login; then
  echo "Release is up."
else
  echo "The new release did not answer on port 3000. Check: journalctl -u hyalotech-web -n 50" >&2
  exit 1
fi
