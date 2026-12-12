#!/usr/bin/env bash
# Daily backup of the Hyalotech database and stored files.
# Runs on the Supabase VPS as root (cron, see docs/deployment.md section 13).
#
# Settings come from /etc/hyalotech/backup.env (all optional):
#   DB_CONTAINER   Postgres container name            (default supabase-db)
#   STORAGE_DIR    Supabase storage files on disk     (default /opt/supabase/docker/volumes/storage)
#   BACKUP_DIR     where backups are written          (default /var/backups/hyalotech)
#   KEEP_DAYS      days of backups to keep            (default 14)
#   OFFSITE        rsync target for a copy elsewhere  (for example backup@<other-host>:/srv/hyalotech)
set -euo pipefail

[ -f /etc/hyalotech/backup.env ] && . /etc/hyalotech/backup.env
DB_CONTAINER="${DB_CONTAINER:-supabase-db}"
STORAGE_DIR="${STORAGE_DIR:-/opt/supabase/docker/volumes/storage}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/hyalotech}"
KEEP_DAYS="${KEEP_DAYS:-14}"
STAMP="$(date +%Y-%m-%d_%H%M)"

umask 077
mkdir -p "$BACKUP_DIR"
log() { echo "$(date '+%F %T') $*"; }

# 1. Database: one custom-format dump (compressed, restorable table by table).
DB_FILE="$BACKUP_DIR/db-$STAMP.dump"
log "dumping database from $DB_CONTAINER"
docker exec "$DB_CONTAINER" pg_dump -U postgres -d postgres -Fc --no-owner > "$DB_FILE.part"
# A dump that pg_restore cannot list is not a backup.
docker exec -i "$DB_CONTAINER" pg_restore --list < "$DB_FILE.part" > /dev/null
mv "$DB_FILE.part" "$DB_FILE"
log "database: $(du -h "$DB_FILE" | cut -f1)"

# 2. Stored files: photos, lab files, training and learning materials.
if [ -d "$STORAGE_DIR" ]; then
  FILES="$BACKUP_DIR/files-$STAMP.tar.gz"
  tar -czf "$FILES.part" -C "$STORAGE_DIR" .
  mv "$FILES.part" "$FILES"
  log "files: $(du -h "$FILES" | cut -f1)"
else
  log "WARNING: storage folder $STORAGE_DIR not found; set STORAGE_DIR in /etc/hyalotech/backup.env"
fi

# 3. Keep the last KEEP_DAYS days.
find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'db-*.dump' -o -name 'files-*.tar.gz' \) -mtime +"$KEEP_DAYS" -delete

# 4. Copy off the server, so a lost server does not lose the backups too.
if [ -n "${OFFSITE:-}" ]; then
  rsync -a --delete "$BACKUP_DIR"/ "$OFFSITE"/
  log "copied to $OFFSITE"
fi
log "backup done"
