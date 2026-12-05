# Supabase (self-hosted)

All schema changes are numbered SQL files in `migrations/`. Seeds are in `seed/`.
Never edit an applied migration: add a new numbered file instead.

## Apply to the VPS database

From Git Bash, with `psql` installed (part of the PostgreSQL client tools):

```bash
export DATABASE_URL="postgresql://postgres:<password>@<vps-host>:5432/postgres"
bash ../scripts/db-migrate.sh          # applies migrations/ in order, records them
bash ../scripts/db-seed.sh             # loads seed/ (idempotent)
```

`scripts/db-migrate.sh` keeps a `public.schema_migrations` table, so running it
again only applies new files.

Without `psql`, use the Node version (same table, same behaviour):

```bash
cd supabase
npm install
npm run migrate                # applies new migrations
npm run seed                   # loads seed/ (idempotent)
npm run seed -- --demo         # also loads demo data (never in production)
```

If the server requires SSL, add `?sslmode=require` to `DATABASE_URL`.

## Create the first Super Admin

From Git Bash, in `web/` (uses the URL and service key in `web/.env.local`):

```bash
npm run create-admin
```

It asks for email, full name, role (`super_admin` or `admin`) and a password
(leave empty to generate one). Running it again for the same email resets the
password and role. Record the credentials in the secure handover document,
never in the repository. Further users are created in the web app under
Administration > Users.

## Demo data

`bash scripts/db-seed.sh --demo` also loads `seed/demo/` (wards, villages,
120 farmers, 240 farms). Never use `--demo` on the production database.

## Database tests

The migrations, RLS policies and permission engine are tested against a
throwaway Postgres 17 (downloaded by npm, no Docker needed):

```bash
cd supabase
npm install
npm test        # expect "All tests passed: N assertions."
```

`tests/supabase-stub.sql` stands in for the Supabase auth and storage schemas;
`tests/*.test.sql` act as real users of each role.
