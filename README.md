# Hyalotech

Digital Agriculture and Farm Intelligence Platform for Hyalosustainers Company Limited.

| Folder | Contents |
|---|---|
| `web/` | Web administration dashboard (Next.js, shadcn/ui) and the `/api/v1` API |
| `mobile/` | Android app for field officers and farmers (Expo) |
| `supabase/` | Numbered SQL migrations, RLS policies and seeds |
| `shared/` | Canonical design tokens |
| `scripts/` | Database migrate, seed and backup scripts |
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
