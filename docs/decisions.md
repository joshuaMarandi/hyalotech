# Decisions log

Ambiguities resolved during the build, newest last. Each entry: decision,
reason, and what would change it.

## D-001 Repository layout without a workspace tool
`web/` and `mobile/` are independent npm projects; `shared/design-tokens.json`
is the canonical colour source, mirrored in `web/src/app/globals.css` and
`mobile/theme.ts`. Reason: npm workspaces plus Expo plus Next adds hoisting
problems on Windows for little gain with only one shared file.
Revisit if more code (types, validation schemas) needs sharing.

## D-002 i18n library: next-intl without locale in the URL
The locale comes from a cookie (`NEXT_LOCALE`) set from the user's profile
language, so URLs stay the same in both languages. Messages live in
`web/src/messages/en.json` and `sw.json`; the Android app will use the same
key structure.

## D-003 Custom API inside the Next.js server
`/api/v1` is implemented as Next.js route handlers on the web server instead
of a separate Node service. One deployment, same auth helpers. Edge
Functions are used only if a job must run inside Supabase (for example a
scheduled reminder).

## D-004 PostGIS optional
Migration 0001 enables PostGIS if the server provides it. Farm boundaries are
always stored as GeoJSON (`jsonb`) as well, so the app works either way.
Distances (nearest dealer) use an SQL haversine function, which is accurate
enough at farm scale.

## D-005 Role on sign-up comes from app_metadata only
New users get the Farmer role unless an admin creates them with a role in
`app_metadata`. A user can never pick their own role, and cannot change
`role_id` on their own profile (column-level grants).

## D-006 Wards and villages loaded in Phase 2
Phase 1 seeds all 31 regions (ISO 3166-2:TZ codes) and the districts of the
main farming regions. The full district, ward and village list will be
imported from an official NBS list in Phase 2. Question for the client:
please supply the list you use, if any.

## D-007 Migrations applied with psql scripts
The Supabase CLI is not installed and the database is self-hosted, so
`scripts/db-migrate.sh` applies numbered files with `psql` and records them
in `public.schema_migrations`. Supabase CLI `db push --db-url` would also
work with the same files.

## D-008 Phase 1 navigation visibility
Until the permission engine exists (Phase 2), the sidebar shows all modules
to Super Admin and Admin, and only Dashboard and Profile to other roles.
Each nav item already carries its module key, so Phase 2 swaps the rule for
`has_permission(module, 'view')` without changing the layout.

## D-009 Next.js proxy for session refresh
Next.js 16 renamed `middleware.ts` to `proxy.ts`. The Supabase session is
refreshed there and unauthenticated users are redirected to `/login`.

## D-010 Mapping the brand accent onto shadcn variables
shadcn uses `--accent` as the hover background of menus and lists, so it holds
a flat tint of the brand accent (`#EAF0FD`). The solid brand accent `#1D4ED8`
drives `--secondary` (secondary buttons), `--ring` (focus ring),
`--sidebar-primary` (active sidebar item) and `--brand-accent` (links, active
states). All values are in `web/src/app/globals.css`.

## D-011 Next.js Cache Components disabled
The scaffold enabled `cacheComponents`. Every dashboard page is per-user and
behind sign-in, so static prerendering gives no benefit and would require a
Suspense boundary around every cookie read. Pages render dynamically per
request. Revisit for public pages (news) if they are ever exposed.

## D-012 shadcn Radix base and the Field component
The shadcn CLI now defaults to the Base UI flavour; the project uses the Radix
flavour (`radix-nova` style), the long-standing shadcn base. The shadcn
registry no longer ships the `form` component; its replacement `field`
(Field, FieldLabel, FieldError) is used with React Hook Form and Zod, which is
the current shadcn form pattern. Generated components were adjusted to the
design rules: backdrop blur removed, shadows capped at `shadow-sm`, toasts
pinned to the light theme, semantic badge variants added.

## D-013 Status badge contrast
Green and amber text on white fail contrast for small labels, so status
badges use a flat tint background, dark text and a coloured dot. The colour
is never the only signal: the label is always present.

## D-014 Rule checks are automated
`node scripts/check-rules.mjs` (also `npm run check:rules` in `web/`) fails on
emoji, gradients, blur, heavy shadows, browser dialogs and missing i18n keys.
Run it before every commit; it is part of `npm run check`.
