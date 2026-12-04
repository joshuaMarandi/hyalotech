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

## Create the first Super Admin

1. Create the user in Supabase Studio (Authentication > Users > Add user), or
   through the admin API.
2. Set the role in the user's app metadata and on the profile:

```sql
update auth.users
   set raw_app_meta_data = raw_app_meta_data || '{"role":"super_admin"}'
 where email = 'owner@example.co.tz';

update public.profiles
   set role_id = (select id from public.roles where key = 'super_admin')
 where email = 'owner@example.co.tz';
```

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
