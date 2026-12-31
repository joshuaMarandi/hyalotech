# Deployment: web app on Ubuntu VPS

This guide is for hosting the web dashboard and `/api/v1` at
`https://hyalotech.hyalosustainers.com`. Everything is done from a terminal.

The web app and Supabase run on different servers:

| Server | Runs |
|---|---|
| Web VPS (Ubuntu, this guide) | Nginx (HTTPS) in front of the Next.js server, which a systemd service keeps running |
| Supabase VPS (already running) | Supabase Docker stack: Postgres, Auth, Storage, Kong |

The web VPS only talks to Supabase through its public HTTPS API URL. The
Postgres port on the Supabase VPS stays closed to the internet.

Files used by this guide, all in [deploy/](../deploy/):

- [hyalotech-web.service](../deploy/hyalotech-web.service): systemd unit.
- [nginx-hyalotech.conf](../deploy/nginx-hyalotech.conf): Nginx site.
- [deploy.sh](../deploy/deploy.sh): pulls, builds and switches the release.
- [rollback.sh](../deploy/rollback.sh): puts the previous release back.
- [web.env.example](../deploy/web.env.example): template for the server secrets file.

Placeholders to replace: `<vps-ip>`, `<github-user>` and the Supabase API URL.

---

## 0. Before you start

1. **DNS.** Add an `A` record for `hyalotech.hyalosustainers.com` that points to
   the web VPS IP. Check it from any terminal:
   ```bash
   dig +short hyalotech.hyalosustainers.com
   ```
2. **Supabase API URL.** Supabase must be reachable over HTTPS. Note this URL, for
   example `https://<supabase-domain>`, together with its anon key and service
   role key. The keys are in the Supabase `.env` file on the Supabase VPS
   (`ANON_KEY` and `SERVICE_ROLE_KEY`).
3. **Private GitHub repository.** Create an empty private repository, for
   example `hyalotech`, with no README. Then push from your PC (Git Bash):
   ```bash
   cd /c/xampp/htdocs/hyalotech
   git remote add origin git@github.com:<github-user>/hyalotech.git
   git push -u origin main
   ```
   `.env` files are git-ignored, so no secrets go to GitHub. Before the first push,
   confirm that nothing secret is tracked:
   ```bash
   git ls-files | grep -iE '\.env|credential|\.pem'
   ```
   This should list only `.env.example` files and `src/lib/env.ts` files.

---

## 1. Prepare the server (once)

Log in as root or a sudo user: `ssh root@<vps-ip>`.

```bash
# Updates and basic tools
sudo apt update && sudo apt -y upgrade
sudo apt -y install git curl nginx ufw

# Firewall: SSH and web only
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw --force enable

# Node.js 22 LTS (the app needs Node 22 or newer)
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt -y install nodejs
node -v    # expect v22.x
```

**Swap.** `next build` needs about 2 to 3 GB of memory. If `free -h` shows less
than 4 GB of RAM, add swap:

```bash
sudo fallocate -l 4G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

**App user and folders.** The app runs as its own user without root rights.

```bash
sudo adduser --system --group --home /opt/hyalotech --shell /bin/bash hyalotech
sudo mkdir -p /etc/hyalotech
# The deploy script may restart the service and nothing else
echo 'hyalotech ALL=(root) NOPASSWD: /usr/bin/systemctl restart hyalotech-web' | sudo tee /etc/sudoers.d/hyalotech
sudo chmod 440 /etc/sudoers.d/hyalotech
```

---

## 2. Give the server read access to GitHub (once)

The server gets a deploy key. It is read-only and works for this one repository
only.

```bash
sudo -iu hyalotech
ssh-keygen -t ed25519 -C "hyalotech-vps-deploy" -f ~/.ssh/id_ed25519 -N ""
cat ~/.ssh/id_ed25519.pub
```

Copy the printed line to GitHub: **repository > Settings > Deploy keys > Add
deploy key**. Leave "Allow write access" off.

Then, still as the `hyalotech` user:

```bash
ssh -o StrictHostKeyChecking=accept-new -T git@github.com   # expect "successfully authenticated"
git clone git@github.com:<github-user>/hyalotech.git /opt/hyalotech/src
exit
```

---

## 3. Server secrets (once)

```bash
sudo cp /opt/hyalotech/src/deploy/web.env.example /etc/hyalotech/web.env
sudo nano /etc/hyalotech/web.env
```

Fill in:

- the Supabase URL, anon key and service role key;
- `NEXT_PUBLIC_SITE_URL=https://hyalotech.hyalosustainers.com`;
- an AI key for pest scans and plan explanations: `GEMINI_API_KEY` (free tier,
  from https://aistudio.google.com/apikey) or `ANTHROPIC_API_KEY`. Without one
  the app still works: plans use the standard explanation and a pest scan says
  the AI is not set up. After changing the key, restart the web service.
- for recent satellite imagery and NDVI on maps: `IMAGERY_CLIENT_ID` and
  `IMAGERY_CLIENT_SECRET` of an OAuth client from the free Copernicus Data
  Space account (https://dataspace.copernicus.eu, User settings > OAuth
  clients), with `IMAGERY_PROVIDER=copernicus`. A paid Sentinel Hub account
  works with `IMAGERY_PROVIDER=sentinelhub`. Without keys the maps say the
  imagery is not set up. The cloud limit and the "recent" window are in
  Settings > System > Satellite imagery.
- locations need no key: they come from https://tzlocations.note.co.tz. After
  the first deploy with it, open Settings > Geography and press "Add all
  regions and districts" once, so every region and district can be used in
  filters.

Then lock the file down:

```bash
sudo chown root:hyalotech /etc/hyalotech/web.env
sudo chmod 640 /etc/hyalotech/web.env
```

Write these values in the secure handover document as well, never in the
repository.

---

## 4. Service and Nginx (once)

```bash
sudo cp /opt/hyalotech/src/deploy/hyalotech-web.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable hyalotech-web

sudo cp /opt/hyalotech/src/deploy/nginx-hyalotech.conf /etc/nginx/sites-available/hyalotech
sudo ln -sf /etc/nginx/sites-available/hyalotech /etc/nginx/sites-enabled/hyalotech
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

---

## 5. First release

```bash
sudo -iu hyalotech bash /opt/hyalotech/src/deploy/deploy.sh
```

The build takes a few minutes. It should end with `Release is up.` At that
point `http://hyalotech.hyalosustainers.com` opens the landing page.

---

## 6. HTTPS (once)

Let's Encrypt certificates renew automatically.

```bash
sudo apt -y install certbot python3-certbot-nginx
sudo certbot --nginx -d hyalotech.hyalosustainers.com --redirect -m <admin-email> --agree-tos -n
sudo certbot renew --dry-run
```

Open `https://hyalotech.hyalosustainers.com` and sign in.

---

## 7. Point Supabase at the new address (on the Supabase VPS)

Sign-in emails and redirects must use the new site. On the **Supabase VPS**,
edit the Supabase Docker `.env`:

```
SITE_URL=https://hyalotech.hyalosustainers.com
ADDITIONAL_REDIRECT_URLS=https://hyalotech.hyalosustainers.com/**
```

Then restart the stack from the Supabase docker folder:

```bash
docker compose up -d
```

---

## 8. Database migrations

`deploy.sh` applies new migrations on every deploy, before it builds the site.
Only files not yet recorded in the `public.schema_migrations` table run, each in
its own transaction, in file order. If one fails, nothing from it is kept, the
deploy stops and the site keeps running the old release.

**Database address (once).** The deploy script reads it from its own file, which
the website never loads:

```bash
sudo cp /opt/hyalotech/src/deploy/db.env.example /etc/hyalotech/db.env
sudo nano /etc/hyalotech/db.env
sudo chown root:hyalotech /etc/hyalotech/db.env
sudo chmod 640 /etc/hyalotech/db.env
```

Fill it in as the template explains. When the database is on another server,
`DB_SSH_TARGET` and `DB_REMOTE_PORT` make the deploy open an SSH tunnel for the
migrations and close it afterwards, so the database port stays closed to the
internet. The Supabase server has to accept the `hyalotech` user's SSH key, the
same key made for GitHub in section 2 (do not create a new one, that would
replace it and break `git pull`). Print it (once):

```bash
sudo cat ~hyalotech/.ssh/id_ed25519.pub
```

On the Supabase server, add that line to `~/.ssh/authorized_keys` of the user in
`DB_SSH_TARGET`, starting it with
`restrict,port-forwarding,permitopen="127.0.0.1:<db-port>" ` so the key can open
only this tunnel. Then connect once from the web server to accept the host key:

```bash
sudo -iu hyalotech ssh -N -o ConnectTimeout=10 user@supabase-server-ip
```

Press Ctrl+C after it connects without asking for a password.

Commands, as the `hyalotech` user (`deploy.sh` runs the first one itself):

```bash
bash /opt/hyalotech/src/deploy/migrate.sh                    # apply waiting files
bash /opt/hyalotech/src/deploy/migrate.sh --status           # list, change nothing
bash /opt/hyalotech/src/deploy/migrate.sh --baseline <file>  # see below
```

**Migrations that were run by hand (once).** If earlier migrations were pasted
into the Supabase SQL editor, the table has no record of them and the deploy
stops with a message. Record the last file you ran by hand, then deploy again:

```bash
sudo -iu hyalotech bash /opt/hyalotech/src/deploy/migrate.sh --baseline 0024_reports.sql
```

This only writes the record; it runs nothing.

**Seeds** (reference data, safe to repeat) are not run by the deploy. Run them
after a migration adds new reference data:

Open the tunnel first if the database is on another server (as in the migration
commands), then:

```bash
sudo -iu hyalotech bash -c 'set -a; . /etc/hyalotech/db.env; set +a; cd /opt/hyalotech/src/supabase && npm run seed'
```

Never run `npm run seed -- --demo` on production.

**First Super Admin.** Run this once, from the web VPS:

```bash
sudo -iu hyalotech bash -c 'set -a; . /etc/hyalotech/web.env; set +a; cd /opt/hyalotech/src/web && npm run create-admin'
```

It asks for the email, name, role and password. Record the credentials in the
handover document.

---

## 9. Updating the site

On your PC:

```bash
git push
```

On the server:

```bash
sudo -iu hyalotech bash /opt/hyalotech/src/deploy/deploy.sh
```

The old release keeps serving until the new build succeeds. If something is
wrong after a release, roll back:

```bash
sudo -iu hyalotech bash /opt/hyalotech/src/deploy/rollback.sh
```

---

## 10. Day-to-day commands

| Task | Command |
|---|---|
| Service status | `systemctl status hyalotech-web` |
| Live logs | `journalctl -u hyalotech-web -f` |
| Last 100 log lines | `journalctl -u hyalotech-web -n 100 --no-pager` |
| Restart | `sudo systemctl restart hyalotech-web` |
| Nginx errors | `sudo tail -f /var/log/nginx/error.log` |
| Test Nginx config | `sudo nginx -t` |
| Disk and memory | `df -h` and `free -h` |

After you change `/etc/hyalotech/web.env`:

- If you changed a `NEXT_PUBLIC_*` value, run `deploy.sh`, because those values
  are compiled into the build.
- For any other value, run `sudo systemctl restart hyalotech-web`.

---

## 11. Android app

Build the APK with these values in `mobile/.env.local` on your PC:

```
EXPO_PUBLIC_SUPABASE_URL=<Supabase HTTPS API URL>
EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon key>
EXPO_PUBLIC_API_URL=https://hyalotech.hyalosustainers.com
```

The app syncs through `https://hyalotech.hyalosustainers.com/api/v1/sync`, so
the site must be on HTTPS first (step 6).

---

## 12. Moving Supabase later

When Supabase moves to this VPS, or to any new server:

1. Update the three Supabase values in `/etc/hyalotech/web.env`.
2. Run `deploy.sh`.
3. Rebuild the Android app with the new `EXPO_PUBLIC_SUPABASE_URL`.

The web app itself does not move.

---

## 13. Backups and restore

[scripts/backup.sh](../scripts/backup.sh) runs on the **Supabase VPS** every
night. It saves:

- the whole database, as one compressed `pg_dump` file (`db-<date>.dump`),
  checked with `pg_restore --list` before it is kept;
- the stored files (farmer and farm photos, scan photos, lab files, training
  and learning materials), as `files-<date>.tar.gz`.

It keeps 14 days and can copy everything to a second server.

### Set it up (once, on the Supabase VPS, as root)

1. Find the storage folder of the Supabase stack. It is the `storage` volume
   next to Supabase's `docker-compose.yml`, for example
   `/opt/supabase/docker/volumes/storage`:
   ```bash
   docker inspect supabase-storage --format '{{range .Mounts}}{{.Source}} {{end}}'
   ```
2. Copy the script and write its settings:
   ```bash
   install -m 700 /path/to/hyalotech/scripts/backup.sh /usr/local/bin/hyalotech-backup
   mkdir -p /etc/hyalotech
   cat > /etc/hyalotech/backup.env <<'CONF'
   DB_CONTAINER=supabase-db
   STORAGE_DIR=/opt/supabase/docker/volumes/storage
   BACKUP_DIR=/var/backups/hyalotech
   KEEP_DAYS=14
   # OFFSITE=backup@<other-host>:/srv/hyalotech
   CONF
   chmod 600 /etc/hyalotech/backup.env
   ```
3. Run it once by hand and check the files:
   ```bash
   /usr/local/bin/hyalotech-backup
   ls -lh /var/backups/hyalotech
   ```
4. Schedule it for 02:30 every night:
   ```bash
   echo '30 2 * * * root /usr/local/bin/hyalotech-backup >> /var/log/hyalotech-backup.log 2>&1' > /etc/cron.d/hyalotech-backup
   ```

A backup on the same server is lost with the server. Set `OFFSITE` to a
second machine (with an SSH key for root), or download the newest files
weekly from your PC:

```bash
scp root@<supabase-vps-ip>:/var/backups/hyalotech/db-*.dump .
```

### Check that a backup restores (monthly)

This restores into a scratch database and counts farmers, without touching
the live data:

```bash
F=$(ls -t /var/backups/hyalotech/db-*.dump | head -1)
docker exec supabase-db psql -U postgres -c 'drop database if exists restore_check' -c 'create database restore_check'
docker exec -i supabase-db pg_restore -U postgres -d restore_check --no-owner < "$F" 2>/dev/null
docker exec supabase-db psql -U postgres -d restore_check -tAc 'select count(*) from public.farmers'
docker exec supabase-db psql -U postgres -c 'drop database restore_check'
```

Some messages about roles or extensions are normal; the farmer count is what
matters.

### Restore after a disaster

Only do this when the live database is lost or damaged beyond repair. Every
change made after the backup is lost, except records still waiting on the
phones, which sync again.

1. Switch on maintenance mode, or stop the web app:
   `sudo systemctl stop hyalotech-web` on the web VPS.
2. On the Supabase VPS, restore the newest good dump over the live database:
   ```bash
   F=/var/backups/hyalotech/db-<date>.dump
   docker exec -i supabase-db pg_restore -U postgres -d postgres --clean --if-exists --no-owner < "$F"
   ```
3. Put the stored files back (stop Supabase storage first):
   ```bash
   docker stop supabase-storage
   tar -xzf /var/backups/hyalotech/files-<date>.tar.gz -C /opt/supabase/docker/volumes/storage
   docker start supabase-storage
   ```
4. Start the web app again (`sudo systemctl start hyalotech-web`), sign in as
   Super Admin and check a few farmers, a soil report and a photo.

---

## 14. Releases with new migrations

New migrations need no separate step: `deploy.sh` applies them (section 8). The
list of what each file adds is in the file's own header comment. After a release
that changes the sync format (the Android app's data), build a new APK.

