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

## D-033 Soil lab workflow
A sample moves collected, dispatched, received, in analysis, results
entered, verified, approved. Only `move_sample()` changes the status or the
laboratory; it checks who may make each step (field officer collects; lab
technicians of the assigned lab receive, analyse and enter results; an
agronomist or manager verifies and approves or sends back with a reason),
writes `sample_status_history` and audits verification and approval.
Results can only be written while the sample is at the lab, and entering
them moves the sample to "results entered". Labs and their technicians are
managed under Settings, Laboratories. Farmers see a sample only once it is
approved, as their soil report.

## D-034 Starting agronomic values
`crop_requirements` holds, for each of the 18 crops and 11 soil parameters,
the deficient, optimal and high thresholds and the nutrient rate to apply
for each class. The seeded values are general East African starting points,
marked "Starting value, to be confirmed by the agronomist" and shown with a
"Starting value" badge until an agronomist saves the row. The calculator
(`web/src/lib/soil/engine.ts`, shared with Android) is deterministic: it
rates each value, sums the nutrient needs, chooses active products
(preferred first, then by stage), rounds to 5 kg or 0.5 l and builds the
calendar: lime 30 days before planting, phosphorus and potassium at
planting, nitrogen top dressing at day 28 (split at days 21 and 42 above
60 kg N/ha) and foliar sprays at days 21 and 35. The nine seeded products
are generic; Hyalofert products are added by the client.

## D-035 AI adapter and fallbacks
AI is used for two things only: the farmer explanation of a computed plan
and the photo diagnosis of a pest scan. Calls go through `web/src/lib/ai`
on the server, using the Anthropic API (`AI_MODEL`, default
`claude-opus-5-5`) with structured answers checked against a schema. Prompts
carry crop, area, nutrient figures, product names and library codes; never
names, phone numbers, GPS or farmer IDs. Each user may make 30 explanation
and 20 diagnosis calls per hour. Every call is logged in `ai_calls`
(provider, model, outcome, latency, tokens) without prompt text. Without a
key, or when a call fails or is refused, the explanation is built from a
bilingual template and the scan is sent to an agronomist, so nothing
depends on AI being available. The AI never decides alone: every plan is
approved by an agronomist, and scans below 70% confidence are reviewed.

## D-036 Soil report PDF through the print page
The soil report is rendered from the approved results and the crop
requirements at `/print/soil-report/:id`, a minimal page the browser prints
or saves as PDF. No PDF files are generated or stored, so a report always
reflects the current requirements and nothing extra is kept in storage.
Server-side PDF generation for bulk reports belongs to Phase 6 reporting.

## D-037 Fertilizer products table name
The calculator's product list is `fertilizer_products`, not `products`, so
the Phase 5 marketplace can own `products` without a clash.

## D-038 Farmers tick calendar tasks; reminders on the phone
Farmers may only view their plans, so ticking a task goes through
`set_calendar_done()`, which checks that the plan is approved and visible.
Ticks made offline are kept over older server copies until they sync. The
Android app schedules a local notification at 07:00 on the due day of each
open task (the nearest 40), rescheduled after every sync; reminders are
opt-in on the plan screen. No push service is involved.

## D-039 Pest scans from the phone
A scan is saved offline with its photo. After the push and the photo
upload, the phone calls `POST /api/v1/pest-scans/:id/diagnose`; the server
checks access with the caller's rights, reads the photo with the service
key and writes the AI result. Field officers receive the scans they took,
farmers their own. The pest library and its registered pesticides reach the
phone whenever they change, so guidance can be read offline.

## D-040 Web hosting on a plain Ubuntu VPS
The web app runs on its own Ubuntu VPS at `hyalotech.hyalosustainers.com`,
separate from the Supabase VPS for now, with plain Nginx, Let's Encrypt
(certbot) and a systemd service instead of CloudPanel, because only terminal
access is available. Code reaches the server from a private GitHub
repository through a read-only deploy key. Secrets live in
`/etc/hyalotech/web.env` on the server only. `deploy/deploy.sh` builds
beside the running release and swaps folders only after a successful build,
keeping the previous release for `rollback.sh`. Steps: `docs/deployment.md`.

## D-041 Maintenance mode
A Super Admin switches maintenance mode on and off under Administration >
Settings > System; it is the `app_settings` row `system.maintenance`
(enabled, optional message). Settings under `system.` can only be written by
a Super Admin, enforced by RLS.

While it is on, every web page, the landing and login pages included, shows
a maintenance notice to everyone except signed-in Super Admins, who see a
banner instead. The sign-in form stays reachable only at `/login?admin=1`,
so a Super Admin can get in to switch it off; anyone else who signs in there
still gets the maintenance page, because the block is by role, not by URL.
`/api/v1` answers 503 with code `maintenance`, so the Android app pauses
syncing and keeps its outbox. `maintenance_status()` is readable before
sign-in so public pages can check it.

It is an operational notice, not a security boundary: if the status cannot
be read the app stays open, and RLS still governs all data.

## D-042 3D farm on the landing page
The landing page is a 3D farm that changes as the visitor scrolls, then one
last screen (features, sign-in, footer). The steps are: an officer and a
farmer, a mapped field, a block of soil, a scanned maize leaf, and fields
coloured by review status. Each step shows a small table with an example of
what the platform records. The examples are invented, never real records.

It is plain three.js, loaded only after the page itself. The client asked for
realistic people, soil and plants, so it uses photo textures and two scanned
people (about 3 MB in `web/public/landing/3d`). All of it is free for
commercial use; sources and licences are in `web/public/landing/3d/CREDITS.txt`,
which must stay with the files.

The server always sends a version with still pictures
(`web/public/landing/farm-*.webp`). Visitors keep it when they ask for less
motion, save data, are on 2G, hold a phone sideways, or have a weak device.
"3G" does not count as slow, because browsers report it for any long delay to
the server. The scene lowers its own quality when frames are slow, and has a
pause button. After changing the scene, remake the still pictures.

## D-043 Walking a boundary on the web, and live walks
Field officers can walk a farm boundary in the web app too (farm form, map,
"Walk"), with the Android app's rules: a point every 3 m, fixes worse than
25 m skipped, or a corner at a time. The map follows the officer, shows the
GPS accuracy and a dashed line back to the start, and asks the browser to
keep the screen on. Browsers stop GPS when the screen locks or the tab is
hidden, and the web needs signal, so the Android app stays the main field
tool. The Android app now draws the walked line over OpenStreetMap tiles
when it has signal, and on a plain card when it does not.

Live walks let supervisors follow a walk in progress on the farm map. The
client asked for it to be ready for later, so it is off until a Super Admin
switches `system.live_walks` on (Settings, System). While on, the phone
sends the line and its position every 10 s through `live_walk_push`. Only
the walk in progress is kept: it is removed when the walk ends, when the
officer starts another, and after 12 hours without an update. Pings are not
audited. Who may watch follows the farm map's view scope: `all` sees every
walk, `region` the walks of officers in their region, and field officers
only their own. Officers should be told before it is switched on, because
it shows where they are.

## D-044 MapLibre worker served from public/
MapLibre 6 builds its worker URL at run time next to its own file, which the
bundler does not ship, so GeoJSON layers (boundaries, clusters, drawn lines)
were not drawn. `scripts/copy-map-worker.mjs` copies the worker to
`web/public/vendor/` before `dev` and `build`, and `base-map.tsx` points
MapLibre at it. The copy is not committed; it follows the installed version.

## D-045 One shared list-and-form screen for simple modules
Phase 5 and 6 modules with a plain list and a create/edit form use
`CrudPage` and `RecordFormDialog` (`web/src/components/shared/crud/`). A
module supplies its dataset, columns, filters, field list and Zod schema;
search, sorting, paging, export, archive and the dialog come from the shared
code. Screens with more behaviour (orders, irrigation runs, ticket threads,
training attendance) add their own dialogs next to it.

## D-046 Views that run as their owner for cross-party lists
A dealer must see the farmer's name on an order, a service provider the
farmer and village of an irrigation schedule, and an institution the farmer
on a consented link, without being able to read the farmers table. Those
views (`orders_list`, `irrigation_schedules_list`, `linkage_requests_list`)
run as their owner and repeat the table's select policy in their WHERE
clause, so they return exactly the rows the caller may see, with only the
farmer columns that party needs. Other views use `security_invoker`.

## D-047 Consent links count as "assigned" for institutions
`scope_allows_farmer` treats a farmer as assigned to a financial provider
user when the farmer has consented to a link with an institution that user
owns. Revoking consent removes the access at once. Farmer names and phone
numbers on link requests stay hidden until consent.

## D-048 Loans use flat interest; seasons are free text
A loan's total due is the principal plus a flat rate for the term
(`principal x rate x months / 12`), which matches how input loans and SACCOS
quote to farmers. Reducing-balance schedules are in future.md. Seasons are
free text defaulting to the year (for example "2026 Masika"), because
regions name seasons differently.

## D-049 Default access to news and support
Migration 0023 gives every role view access to news, and lab technicians,
field officers, agro-dealers, service providers and financial providers the
right to raise and follow their own support tickets. It only fills cells
that had no access, so changes made in Roles and permissions are kept.

## D-050 PDF export through the browser's print dialog
Lists print as PDF from `/print/report/<dataset>`, a print-ready table of up
to 2,000 rows built by the same code as the Excel and CSV export, opened from
every Export menu. The browser's "Save as PDF" makes the file, as with soil
reports, so no PDF library or server-side renderer is needed and Swahili
text prints correctly. Saved reports store a list's search, filters and sort
and run through the same export and print routes, so RLS applies each time.

## D-051 Glass style, dark by default
The client asked for a professional dashboard look with glassmorphism across
the web and Android apps, replacing the flat style of NFR-UI-01. Both apps
now use translucent panels with a soft blur over a deep navy page with faint
brand glows. Dark is the default; each user can switch to a light version
(web: user menu, stored in a cookie; Android: More tab, stored on the phone).
Gradients and blur are defined only in `web/src/app/globals.css` and
`mobile/src/components/glass.tsx` / `mobile/src/theme.ts`; the rule check
still rejects them anywhere else, so components use the shared tokens. The
public landing page and printed pages stay light.


## D-052 MDV-style shell replaces the glass look (supersedes D-051 on web)
The client's change request (docs/client/plan.md, Part 0) sets one layout for
every signed-in page: a dark collapsible sidebar, a sticky top bar holding the
breadcrumb, page title, date filter and tools, and clean pages with no titles
or intro text in the content. It forbids gradients, "including the current
background glow". The web app therefore drops the glows and translucent cards:
cards are solid, and only the top bar keeps a light frosted blur. The colours
(#0C1D4E, #1D4ED8), the light and dark themes and the theme switch stay. In
dark mode the primary is lifted to #3B82F6 so buttons and links keep enough
contrast on the navy page. Type is DM Sans with Geist Mono for codes and
figures. The Android app keeps D-051 until its own pass in this change request.

## D-053 Profit and loss is calculated in one database function (Part 5)

`finance_pnl_report` works out every figure from sales, expenses and loan repayments, so the page, the Excel file and the printed page always agree and nothing is typed in. Revenue is the value of sales (paid or not); money received and still owed are shown beside it. Loan principal is left out; the interest share of each repayment (amount x interest / total due) is an expense in the month it was paid. Expenses recorded for the whole farm stay on their own "Whole farm" line by crop and plot instead of being split. Unsold stock is reported in kg, never as revenue. The default range is this year.

## D-054 Buyer marketplace: own roles, shared views and a recorded sale (Part 6)

Buyers, aggregators and distributors are three new roles with their own menu; they never read farmer records. They see suppliers through views that run with owner rights and repeat the access rule in their WHERE clause, so a buyer gets the supplier's name, region and verification mark but nothing else, and the farmer's phone only once the farmer accepts an inquiry or confirms an order. A "ready now" listing is tied to a harvest batch and can never offer more than its unsold stock less open orders. Grade, moisture and farmer "verified" marks are set only through functions that check the approve permission; editing the value clears its mark. Purchase requests are matched in the database (crop first, then grade, moisture, region, quantity, timing and verification, out of 100), filling the requested amount from several farmers, and both sides are notified. Completing an order records a normal harvest sale against the farmer's batches, so stock, Sales and Profit and loss stay correct without double entry. There are no online payments.

## D-055 Survey tables and attachments travel with the response (Part 7)

A table question stores its rows inside the response's answers (a list of objects keyed by column id), so the shared validation in `survey/logic.ts` checks it on the phone, in sync and on the web alike. Attachments are a list on the response (`attachments`), not a separate table: the Android app sends the list with the answers and its offline queue uploads the files later to the private `survey-attachments` bucket, each under the response's own folder. The submitter and staff with edit rights change the list through `set_response_attachments`; like the answers, it is locked once the response is validated. The phone attaches photos (camera or gallery); PDF, Word and Excel files are attached on the web. Agronomists now create, publish and assign questionnaires; admin rights are unchanged. Survey reports are built from the responses in one loader shared by the page, Excel and print.

## D-056 Demo plots: company money, area-split costs and a locked registration (Part 9)

Demo plots follow the Demonstration Plot Form (sections A to M and the checklist) in their own tables, apart from farmer records: their costs and income never enter farmer Profit and Loss. The registration (A, A1, A2) can be changed by the officer only while it is a draft; once approved only someone with the approve permission can change it. Every field record (logs, applications, visits, expenses, harvests, field days, block germination) is refused by a database trigger while the plot is a draft or closed, so nothing can be recorded before approval. Recording the planting date moves an approved plot to Established; the first field record after planting moves it to In progress, and harvests for every block move it to Harvested. Costs can be typed in a log, an application or the expenses list; the `demo_plot_costs` view reads each source once, so nothing is entered twice. Per-block results split shared costs (no block, or several blocks) by block area; yield uses marketable kg when recorded, else fresh kg; the change is measured against the average of the control blocks. Planned application dates are the actual planting date plus days after planting. The baseline links a soil sample instead of copying its results. Photos keep the browser's GPS position and the file's time; submission needs at least four site photos with GPS and time.

## D-057 Farm mapping: satellite first, area centres looked up once, acres on screen

Every map uses the one `BaseMap` and opens on the satellite view; the street map is one tap away and the choice is remembered. Adding a farm goes Region, District, Ward: each pick moves the map, using a centre point looked up once from OpenStreetMap's Nominatim on the server (only place names are sent, requests are spaced a second apart) and stored on the region, district or ward. After the ward the mapping window opens: GPS (centre point from the device, with its accuracy), Boundary (tap the corners, or stand at each and take a GPS fix) and Walk. Location errors (not https, blocked, no fix, timeout) are shown, never swallowed. Sizes are typed and shown in acres with a switch to square metres; the database keeps `size_ha` for the Android app and older reports and adds `area_m2`, which follows it.

## D-058 Demo plots are mapped, not typed; six block types

The plot's GPS point, boundary and area come from the mapping window (the same one as farms); the area is the geodesic area of the boundary, worked out again in the database, and shown in acres with a switch to square metres. Altitude is measured: the device GPS when it gives one for the point, else an elevation model (Open Topo Data SRTM 30 m by default, `ELEVATION_API_URL` to change it) called from the server; the source is stored and shown. The old "map reference" text is only shown for plots registered before. Blocks are drawn the same way and have one of six types (negative control, farmer practice, standard control, competitor, Hyalofert, combined); the first three count as controls. The change in yield is measured against the farmer practice block, or the average of the controls when there is none. Printed titles are centred.

## D-059 Soil results are rated by the reference table in Settings; recommendations are worked out, not typed

Lab results are rated against `soil_reference_ranges` (Settings > Soil test configuration references), seeded from the SUA Master Soil Fertility Interpretation Reference, not against the crop requirements. A reference converts the lab unit first (`convert_factor`, for example mg/kg to % for nitrogen) and can have variants by soil texture (picked from the sample's texture result, loamy when unknown) or by test method (Bray-Kurtz 1 by default, Olsen as an option). C/N ratio and ESP are worked out from the results and rated the same way. Text classes (pH, EC) are bands with their own names. Crop requirements are now one row per parameter with unit, minimum, maximum and notes; the recommendation compares them with the soil: kg/ha or kg/acre requirements give an amount to apply, other units give raise, lower or within range, and a unit that does not match is flagged instead of guessed. The soil sample screen shows only sample, lab, date and status; results, the report and the recommendations are separate, and the report and the recommendations print separately or together. The seven labs are seeded by name if missing.

## D-060 Pest scan answers straight away; no agronomist approval; AI chat; free AI option

A scan is diagnosed by the AI and the answer is final: the top match, how sure the AI is, other possibilities and the library guidance. Below 70% the farmer is told the AI is not very sure and to compare the symptoms and call the field officer. There is no review step any more; old scans waiting for review became Diagnosed (or Not diagnosed when the AI never answered) and confirmed or corrected scans keep their history. When the AI cannot answer, the scan stays Not diagnosed and the person sees why (not set up, too many scans, photo unreadable, no answer in time) and can try again. Follow-up questions go to the AI with the crop, the diagnosis and the library guidance only, and are kept on the scan (`pest_scan_messages`; only the server writes answers). `scan_help_contacts()` gives the officer who registered the farmer, up to three agronomists of the region (any region when it has none) and the support line, for tap-to-call, with a link to a support request. The AI adapter now also speaks to Google Gemini over REST (`GEMINI_API_KEY`, free tier, default model gemini-2.5-flash); when no provider is set it uses whichever key exists. Grok has no free API tier, so it was not added. Scans can also be taken on the web (New scan).

## D-061 Costs and harvests are recorded once, in the farm activity

An activity carries its cost lines (category, what it was for, amount in TZS). Each line is a `farm_expenses` row with `activity_id`, written by `save_activity_costs()`, so Expenses, the totals and Profit and Loss keep reading one table and nothing is typed twice. The expense follows the activity's farm, plot, crop and date; archiving the activity archives its expenses. A harvesting activity with a quantity keeps one `harvests` row in step (and a harvest edited on the Harvests page writes back to its activity); a harvest that already has sales cannot be reduced below what was sold or archived. New activity type "General expense" covers costs that are not field work. Recording an expense or a harvest directly on its own page still works (receipts, variety, season), and is still one row; those pages show which rows came from an activity. Cost lines are shown to people who may record expenses for that farmer.

## D-062 Buyer / distributor dashboard and aggregators registered by staff

Buyer, aggregator and distributor accounts share the buyer dashboard. Besides the earlier figures it shows the number of verified aggregators, the person's own volume ordered and completed, the crops available now (kg and listings per crop, each opening the market filtered by crop), the person's orders for the last six months and their purchases by crop. Staff with the buyer approval permission register an aggregator, distributor or buyer on Admin > Buyers: the server creates the account with one of the three buyer roles only, and the business profile starts verified. The team member who works as distributor gets their account this way.

## D-063 Agro dealer location: GPS, a pin on the map or an address search; all shops on one map

A dealer's location is no longer typed as latitude and longitude. "Capture location" opens a window with three ways in: the device GPS (with its accuracy shown, and a warning above 25 m), a pin dropped or dragged on the satellite map, or an address search. The help text tells the person to stand at the shop entrance. The search goes through our server (`/api/v1/geo/search`) to OpenStreetMap Nominatim, limited to Tanzania, with a generic user agent, at most one request a second and results kept for a day; no user or project detail is sent. The dealer keeps `gps_accuracy_m` (GPS only) and `location_source` (gps, map or address). Points outside Tanzania are refused. The Map button on Agro dealers shows every shop the person may see that has a location, coloured by status, with a popup giving the name, contact, status and a link to the shop. The same point picker is a form field (`type: "point"`) for other records that need one location.

## D-064 Recent satellite imagery and NDVI (Sentinel-2), never "live"

Satellites pass over a place every few days, so maps offer "Recent imagery", not live imagery. The farm registration and demo plot mapping window, the farm and plot preview maps and the farm map have a Recent imagery switch next to satellite/street: Off, the true-colour image or NDVI (crop health, five colour steps from red to dark green, with a legend). The image shown first is the newest one at or below the cloud limit (default 20%) within the recent window (default 30 days); otherwise the newest clear one at all, labelled with its date and "no clear image in the last 30 days"; otherwise the least cloudy one; or a message when there is none. The date and cloud cover are always on the map, and a date list lets people compare older images. Both limits are in Settings > System > Satellite imagery (`app_settings` key `imagery.search`). Images come from Sentinel-2 L2A (free, about every five days, 10 m) through the Copernicus Data Space Sentinel Hub APIs; `IMAGERY_PROVIDER` picks the provider (copernicus or sentinelhub, more can be added in `lib/imagery`) and the keys stay on the server. The browser only calls our routes: scenes (image dates over the view), tiles (drawn on demand, only from zoom 10, cached a week in the browser and a day on the server) and NDVI. A farm shows the average NDVI inside its boundary on the latest usable image and a trend over 3, 6 or 12 months; a demonstration plot does the same for the plot and each mapped block on its Crop health tab, so a treatment can be compared with farmer practice. Clouds, shadows and snow are masked; a day counts only when at least half of the area is clear. Boundaries are read with the caller's own rights, and each person has hourly limits on scenes, tiles and NDVI requests.

## D-065 Crop targets: duration from planting to harvesting, and yield target per acre

Each crop has one set of targets (`crop_targets`), edited at the top of the crop requirements dialog: Crop, then duration from planting to harvesting (min and max whole days) on the same row (two lines on a phone), and below it the yield target per acre in kg (default), tonnes or bags per acre. Min cannot be above max; the yield must be above 0. The same permissions as crop requirements apply. The requirements list shows "Yield target per acre" and "Duration (days)" and finds them in the search. Units are per acre throughout. `harvest_vs_target` puts every harvest beside the targets: yield per acre (from the plot's area, else the farm's), percent of target (bags only against harvests in bags), the planting date (latest planting activity on that farm and plot for the crop, on or before the harvest), the days from planting and whether that was early, within or late. The Harvests list and its export show this; the soil report's recommendations table shows each crop choice's targets.

## D-066 Tanzanian locations come from the Tanzania Locations API (NOTE TZ)

Every place picker reads https://tzlocations.note.co.tz: region, district, ward and street (mtaa, village or shehia), each list loaded when the level above is chosen and cleared below on change, plus a search by name that fills every level. Places are identified by the API's url, never by name, and nothing is typed in or invented; only a street that is not listed (or a ward with no streets) may be typed. Lists are cached for a day (on the phone they are kept for offline use), and 429 answers are retried after a pause. The app's regions, districts, wards and villages tables stay, because records, region permissions, filters and reports link to them: when a place is picked, the server reads it from the API and `link_tz_location()` (service role only) finds the row with that url, links an older row with the same name under the same parent, or adds it, keeping the url and post code (a street uses its ward's). Forms still save the app's ids. On Android the farmer form sends the picked url with the farmer, and the sync push turns it into ids (it waits and retries when the API does not answer); with no signal and no saved list, the phone's own lists are used. Settings > Geography shows how many places are linked and adds every region and district from the API in one go; adding places by hand there is gone. List filters keep reading the app's tables. The credit "Location data: Tanzania Locations API by NOTE TZ" is shown under every address form, in the app footer, on the landing page and in the Android form, as the API's terms require.

Every form that records a place uses the same picker as the farmer form (search, then region, district, ward and street), stopping at the deepest level its table keeps: farmers, farms and demo plots go down to the street; trainings, agro dealers, field officers and buyer profiles stop at the district. Forms that keep only a region (user scope, labs, buyer registration, market prices, financial providers) use the API's region list on its own. Demo plots gained ward and village links (0048); their ward and village text stay as the names, so plots registered before still show them until the place is picked again. A pick shows at once and the level below loads straight away while the pick is saved in the background; a later pick wins over an earlier one still being saved.
