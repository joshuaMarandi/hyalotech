# Hyalotech

Digital Agriculture and Farm Intelligence Platform for Hyalosustainers Company Limited.

| Folder | Contents |
|---|---|
| `web/` | Web administration dashboard (Next.js, shadcn/ui) and the `/api/v1` API |
| `mobile/` | Android app for field officers and farmers (Expo) |
| `supabase/` | Numbered SQL migrations, RLS policies and seeds |
| `shared/` | Canonical design tokens |
| `scripts/` | Database migrate and seed scripts, the nightly backup (`backup.sh`) and the shared-code copier |
| `docs/` | SRS, architecture, ER diagram, journeys, API, wireframes, decisions |

## Web: run locally (Git Bash)

```bash
cd web
cp .env.example .env.local      # then fill in the Supabase URL and anon key
npm install
npm run dev                     # http://localhost:3000
```

## Database

See `supabase/README.md`.

## Running the system

- Deployment, updates, backups and restore: [docs/deployment.md](docs/deployment.md)
- Handover: [docs/handover.md](docs/handover.md)
- User guide by role: [docs/user-guide.md](docs/user-guide.md)
