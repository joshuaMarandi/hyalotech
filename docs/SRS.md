# Hyalotech Software Requirements Specification (SRS)

Version 0.1 (Phase 1 draft for approval) - 4 December 2026
Client: Hyalosustainers Company Limited, Tanzania
Delivery window: 4 December 2026 to 18 January 2027

## 1. Purpose

Hyalotech is a digital agriculture and farm intelligence platform. It records
farmers and their farms, collects field data offline, runs soil sampling
through a laboratory workflow, produces agronomist-approved fertilizer and
foliar recommendations, supports farm finance and a simple input marketplace,
and gives company management dashboards and reports.

## 2. Scope

| In scope | Out of scope (API must not block them) |
|---|---|
| Web administration dashboard | iOS app |
| Android app (field officers and farmers) | IoT soil sensor integration |
| Backend (self-hosted Supabase plus `/api/v1`) | Online payments |
| One central Postgres database | Lending decisions (records only) |
| Deployment, documentation, handover | |

## 3. Users and roles

| Role | Main goals | Platform |
|---|---|---|
| Super Admin | Full control, edits the permission matrix | Web |
| Admin | Day-to-day administration within limits set by Super Admin | Web |
| Agronomist | Reviews soil results, approves recommendations, manages crop and pesticide references | Web |
| Lab Technician | Receives samples, uploads results for their lab | Web |
| Field Officer | Registers farmers and farms, fills surveys, takes samples, works offline | Android (web read access) |
| Farmer | Sees own farms, reports, recommendations, calendar, finance, marketplace | Android |
| Agro-dealer | Manages own products and orders | Web and Android |
| Service Provider | Irrigation jobs and schedules | Web |
| Financial Service Provider | Sees farmer summaries shared with consent | Web |
| Management Viewer | Read-only dashboards and reports | Web |

Data visibility scopes: `own`, `assigned`, `region`, `all` (see section 6).

## 4. Functional requirements

Requirement IDs are referenced from tests and the UAT checklist.
W = web, A = Android.

### 4.1 Platform and access (FR-PLT)

- FR-PLT-01 (W/A) Email and password sign-in; optional phone OTP for farmers.
- FR-PLT-02 (W) Sessions expire; login is rate-limited.
- FR-PLT-03 (W) Profile page: personal details, change password, avatar, language, notification settings, active sessions.
- FR-PLT-04 (W/A) English and Swahili interface; user choice is stored on the profile.
- FR-PLT-05 (W) Permission engine: roles, permissions (module, submodule, action), role permissions with scope. Super Admin edits the matrix; Admin edits only what Super Admin allows.
- FR-PLT-06 (W) Audit log of every create, update, delete and approval with old and new values.
- FR-PLT-07 (W) User management and field officer management (region, assigned farmers).
- FR-PLT-08 (W) Global search via command palette; notifications bell.

### 4.2 Farmers, farms and mapping (FR-FRM)

- FR-FRM-01 (W/A) Farmer profile with Farmer ID `HF-F-000001`, photo, phone, region, district, ward, village, crops grown, language.
- FR-FRM-02 (W/A) Farm or plot with Farm ID `HF-P-000001`: crop, size, GPS point, boundary polygon, photos, ownership. A farmer can have many farms.
- FR-FRM-03 (W) Boundary drawn on map. (A) Boundary captured by walking the perimeter.
- FR-FRM-04 (W) Map of all farms with filters (region, crop, officer), clustering, boundaries.
- FR-FRM-05 (W) Farmer and farm lists with Excel/CSV import and export.

### 4.3 Field operations (FR-FLD)

- FR-FLD-01 (W) Questionnaire builder: sections; types text, number, single choice, multiple choice, date, GPS, photo, signature, yes/no, rating; required rules; conditional logic; publish and version.
- FR-FLD-02 (W) Assign surveys and visits to field officers by region with due dates and status.
- FR-FLD-03 (A) Assignment list, farmer lookup, survey filling, GPS and photo capture, farmer and farm registration, validation before save.
- FR-FLD-04 (A) Full offline mode with automatic sync and conflict handling (section 7).
- FR-FLD-05 (W) Response review with validation status, charts, tables and export.

### 4.4 Soil, laboratory and recommendations (FR-SOIL)

- FR-SOIL-01 (W/A) Soil sample with Sample ID `HF-S-000001` linked to farmer and farm: date, depth, GPS, photo.
- FR-SOIL-02 (W) Lab status flow: Collected, Dispatched, Received, In Analysis, Results Uploaded, Verified, Approved, recording who and when.
- FR-SOIL-03 (W) Results entry by form and CSV: pH, organic matter, N, P, K, Ca, Mg, micronutrients, EC, texture.
- FR-SOIL-04 (W/A) Soil health report per farm (screen and PDF) against crop thresholds, with deficiency flags.
- FR-SOIL-05 (W) Editable crop requirements table; deterministic fertilizer and foliar calculator.
- FR-SOIL-06 (W) AI-assisted recommendation package with Hyalofert products and application calendar; agronomist reviews, edits and approves; approver and edits recorded.
- FR-SOIL-07 (A) Farmer sees only approved recommendations and the calendar with reminders.
- FR-SOIL-08 (A) Pest and disease scanner: top 3 candidates with confidence, description, crop protection advice; saved per farm; low confidence labelled and sent to an agronomist.
- FR-SOIL-09 (W) Pesticide and insecticide reference database.

### 4.5 Farm management, finance and services (FR-FIN)

- FR-FIN-01 (A/W) Activity log (planting, weeding, spraying, irrigation, harvesting) with dates and photos.
- FR-FIN-02 (A/W) Fertilizer and foliar application records linked to the recommendation.
- FR-FIN-03 (A/W) Irrigation schedules; (W) service provider dashboard.
- FR-FIN-04 (A) Expenses by category, harvest batches, sales and income, automatic profit and loss per crop and season.
- FR-FIN-05 (A) Next-season production forecast and budget planner.
- FR-FIN-06 (A/W) Loan and repayment records.
- FR-FIN-07 (W) Fertilizer and pesticide price references with effective dates.
- FR-FIN-08 (W/A) Marketplace: dealer accounts, catalogue, nearest dealers by distance, order lifecycle (placed, accepted, prepared, completed), manual payment method and status.
- FR-FIN-09 (W) Financial provider accounts and farmer linkage requests with farmer consent.

### 4.6 Knowledge, support and reporting (FR-KNW)

- FR-KNW-01 (W) Training sessions, venue, date, attendance, materials.
- FR-KNW-02 (W/A) Learning centre: articles, videos, photos, categories, search.
- FR-KNW-03 (A) Click-to-call, WhatsApp and email support links. (W) Support tickets with Open, In Progress, Resolved.
- FR-KNW-04 (W) News and publications.
- FR-KNW-05 (W) Management dashboard (section 10 of the build brief) and report builder with saved reports and Excel, CSV, PDF export.
- FR-KNW-06 (A) Farmer dashboard: season summary, upcoming applications, latest soil report, income vs expenses, price trends.

## 5. Unique identifiers

Farmer, Farm and Sample IDs are generated only by the database from Postgres
sequences. Offline devices create records with a client UUID; the server
assigns the human-readable ID when the record syncs, and the client UUID is
kept as an idempotency key so a repeated upload cannot create a duplicate.

## 6. Security and privacy (NFR-SEC)

- Row Level Security on every table; permissions checked by
  `has_permission(module, action)` and scope helpers inside policies.
- Service keys only on the server. AI keys only on the server.
- Farmer personal data, photos and GPS in private buckets with signed URLs.
- Upload type and size limits; Android compresses images before upload.
- Audit log for every write and approval.
- Daily database backup with documented restore.

## 7. Offline and sync (NFR-OFF)

- Assigned farmers, farms, surveys, lookups and references cached in SQLite.
- Every write goes to a local outbox; sync on reconnect and on demand.
- Photos upload after data, with retry and resume.
- Conflicts: server wins for reference data; client UUID for offline creates;
  last-write-wins with audit for edits; unresolved items shown in a conflict list.
- Header shows Online, Offline, Syncing, N pending. No silent data loss.

## 8. Other non-functional requirements

| ID | Requirement |
|---|---|
| NFR-UI-01 | No emoji; no gradients or glows; solid cards with a frosted top bar only, from the design tokens, light and dark themes with a switch; shadcn/ui only on web (D-052) |
| NFR-UI-02 | Create, edit, view, approve and confirm flows in Dialog, Sheet or AlertDialog |
| NFR-UI-03 | Every list: search, filters, sorting, pagination, export where needed |
| NFR-UI-04 | Android touch targets at least 48dp, high contrast for sunlight |
| NFR-A11Y-01 | Keyboard navigation, visible focus, labelled inputs, sufficient contrast |
| NFR-PERF-01 | List pages render the first page in under 2 seconds on a 3G-class link for 10,000 farmers (server-side pagination) |
| NFR-I18N-01 | All user-facing text through the i18n layer; English and Swahili |
| NFR-QA-01 | Automated tests for permission engine, sync logic, fertilizer calculator |

## 9. Assumptions and open points

See `docs/decisions.md` for decisions taken and `docs/future.md` for ideas
outside the contract scope.
