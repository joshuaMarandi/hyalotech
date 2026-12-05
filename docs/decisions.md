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

## D-015 Phase 2 started on "PROCEED"
The client replied "PROCEED" at the Phase 1 checkpoint. That was taken as
approval of Phase 1 and of the open-question defaults below.

## D-016 Wards and villages in demo data only
No official ward and village list was supplied. Regions and districts are
seeded for real (supabase/seed/0001_geography.sql). Wards and villages for
the demo are made up (`--demo` seed only), and the Settings page lets an
administrator add and rename real ones. Places are renamed, never deleted,
because farmers and farms refer to them.

## D-017 Users are created with an initial password
There is no SMTP yet, so invitation emails cannot be sent. An administrator
creates the user with an initial password (at least 10 characters with
letters and numbers) and shares it privately. Once SMTP is configured an
"invite by email" option can replace it (docs/future.md). Role changes go
through the audited `admin_update_user()` function as the caller; the
service key is used only for the Auth admin call, on the server.

## D-018 List views with security_invoker
Dashboard tables read views (`farmers_list`, `farm_plots_list`, `users_list`,
`field_officers_list`, `audit_logs_list`) created with
`security_invoker = true`, so the caller's RLS applies to every base table.
The browser list and the server export use the same dataset definition
(`web/src/lib/datasets`), so an export always matches the filtered list.
Exports are capped at 50,000 rows per file.

## D-019 Roles list is not paged
There are ten fixed system roles, so the Roles page is a plain table without
search, paging or export. The work happens in the permission matrix dialog.
Super Admin opens or locks each module row for Admin (the `admin_editable`
flag); `save_role_permissions()` enforces the same rules in the database.

## D-020 Imports are all or nothing
Excel/CSV imports (farmers, farms) validate every row first and report each
problem by row and column. Nothing is inserted unless every row is valid;
the insert is one statement under the caller's RLS. Limits: 5 MB and
5,000 rows per file.

## D-021 Database tests and type generation
`cd supabase && npm test` runs migrations, seeds and SQL assertions on an
embedded Postgres with a small Supabase stub (auth, storage, roles), so it
needs no Docker. `npm run gen-types` writes `web/src/lib/database.types.ts`
from the same migrations. The two use different ports so they can run
together.

## D-022 Farm map without a glyph server
Cluster counts on the farm map are HTML markers, not map text layers, so the
map needs no font (glyph) server. Boundaries are drawn from zoom 12. One map
load shows at most 10,000 farms and says so when more match.

## D-023 Surveys are versioned JSON definitions
A survey's sections, questions and show-if conditions are one jsonb
definition per version (`survey_versions.definition`), not rows per
question. Publishing (`publish_survey`) checks the structure and freezes the
version; editing a published survey starts a new draft version, and
responses keep the version they were answered in. Answers are one jsonb
object per response keyed by question id; there is no `response_answers`
table. Exports add one column per question when filtered to one survey.
The same validation code (`web/src/lib/survey/logic.ts`) runs in the
builder, on the server during sync and in the Android app (a generated copy,
see D-028). The builder is a full page; a question is edited in a Sheet.

## D-024 Mobile sync protocol
Offline work goes to an ordered outbox on the phone and is pushed in batches
of at most 200 items. Every created record carries a `client_uuid`, so a
repeated push is answered `duplicate` and never creates a second record;
children refer to parents created offline by that `client_uuid`. Updates
carry the server `updated_at` the phone last saw: when the server row changed
in between, the phone's version is still applied (last write wins) and the
result is `conflict`, which is logged in `sync_events` and shown to the
officer as a notice. Rejected items carry a code (validation, forbidden,
not_found, parent_pending, locked, server_error) and wait in the Sync tab for
Retry or Discard; server errors are retried five times first. Photos are
uploaded after their item is accepted, to the path the server returned.
Pull returns changes since the last pull with a five-minute overlap, plus
the full list of farmer and farm ids the user may see, so records that were
reassigned away are removed from the phone unless they have unsent changes.
Each table returns at most 5,000 rows per pull with `truncated`; the app
pulls again, up to ten rounds per sync.

## D-025 Android session and local data
The Supabase session is stored in `expo-sqlite/kv-store` and the app's data
in one SQLite database. The app works offline after one online sign-in.
When a different user signs in on the same phone, the previous user's local
data is wiped first. "Sign out and remove data" warns when unsent work would
be lost. Only public values (`EXPO_PUBLIC_*`: Supabase URL, anon key, API
URL) are built into the app; service keys never leave the server.

## D-026 Android package and icons
The Android package id is `com.hyalosustainers.hyalotech` (confirmed by the
client on 6 Dec 2026). It cannot be
changed after the first Play Store upload. The app uses Expo's placeholder
icon and splash until the client supplies the logo. Location is requested in
the foreground only; boundary walking needs the app open. The microphone and
background location permissions are blocked in `app.json`.

## D-027 Reference data per region on the phone
Crops, regions and districts are downloaded in full. Wards and villages are
downloaded only for the user's region (all of them for users without a
region), to keep the first sync small on mobile data.

## D-028 Shared modules between web and Android
Dependency-free TypeScript modules (survey logic, sync contract) are written
once under `web/src/lib` and copied into `mobile/src/lib/shared` by
`node scripts/sync-shared.mjs`. The copies carry a "generated" header, and
`scripts/check-rules.mjs` fails when a copy differs from its source.

## D-029 Android icons and peer dependencies
Icons are a small set drawn with react-native-svg after the Lucide outlines
the dashboard uses (`mobile/src/components/icon.tsx`), because
lucide-react-native would not install. Expo SDK 58 pins react 19.3.0 while
react-dom, which only the web build of expo-router uses, asks for 19.3.1, so
`mobile/.npmrc` sets `legacy-peer-deps=true`. Always add packages with
`npx expo install`.

## D-030 Survey media and farm photos
Photos are resized to at most 1600 px and saved as JPEG at 70% quality
before they are stored on the phone. Signatures are PNG. Files stay in app
storage until uploaded to private buckets (`survey-media`, `farm-photos`)
and are shown on the dashboard through signed URLs only.

## D-031 Public landing page
`/` is a public page that presents the platform; everything else still
requires sign-in. It shows built features, and lists later-phase modules
under "Coming in the next releases" so it claims nothing that is not there.
Its dashboard and phone pictures are HTML mock-ups with example figures and
no farmer data. Signed-in visitors see "Open dashboard" instead of "Sign in".

## D-032 Dashboard home built early
The dashboard home was a placeholder until Phase 6. It now shows the data
that exists after Phase 3: farmers, farms, area, field officers, survey
responses and review status, registrations by month, farmers by region and
gender, farms by crop, the review queue and overdue assignments. All figures
come from one database function, `dashboard_summary()`, which runs with the
caller's rights, so each role sees only its own scope; cards for modules the
user cannot view are hidden. Soil, recommendation and finance figures are
added to the same function in their phases.
