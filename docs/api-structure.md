# API structure

Two surfaces, both behind the same Supabase Auth JWT:

1. **PostgREST** (`<SUPABASE_URL>/rest/v1/...`): simple CRUD and RPC under RLS.
   Used by both clients for lists, detail views and single-row writes.
2. **`/api/v1`** (Next.js route handlers on the web server): multi-step
   workflows, file generation, AI calls and the mobile sync batch. All
   endpoints are versioned; breaking changes go to `/api/v2`.

## Conventions for `/api/v1`

- Auth: `Authorization: Bearer <supabase access token>` (Android) or the
  session cookie (web). Requests without a valid user return `401`.
- The handler creates a Supabase client **with the caller's JWT**, so RLS
  applies. The service key is used only for system writes (AI request log,
  generated files) and never returned.
- JSON in and out. Request bodies validated with Zod; invalid input returns
  `422` with `{ error: { code, message, fields: { name: message } } }`.
- Lists: `?page=1&pageSize=25&sort=created_at.desc&q=...&filter[region]=3`.
  Responses: `{ data: [...], page, pageSize, total }`.
- Errors: `{ error: { code: "forbidden" | "not_found" | "conflict" | "rate_limited" | ..., message } }`.
- Idempotency: create endpoints accept `client_uuid`; repeating the request
  returns the existing record with `200` instead of creating a duplicate.
- Rate limits: login (Supabase Auth config), AI endpoints per user per hour.

## Endpoint map

| Method and path | Purpose | Phase |
|---|---|---|
| `GET /api/v1/health` | Liveness and version | 1 |
| `GET /api/v1/me` | Profile, role and effective permissions | 2 |
| `POST /api/v1/users` | Create user with role and initial password (D-017) | 2 |
| `PATCH /api/v1/users/:id` | Change name, phone, role, region, status, password | 2 |
| `POST /api/v1/import/:dataset` | Excel/CSV import of farmers or farms, mode=validate or commit, row-level errors (D-020) | 2 |
| `GET /api/v1/import/:dataset/template` | Excel import template with an Instructions sheet | 2 |
| `GET /api/v1/export/:dataset?format=csv\|xlsx&cols=` | Exports for any list with its current filters; `cols` keeps only the listed columns (saved reports) | 2 |
| `POST /api/v1/sync/push` | Mobile outbox batch (max 200 items, in order): farmers, farms, farm photos, soil samples, pest scans, farm activities, expenses, harvests, survey responses, assignment status, calendar ticks. Per item `applied`, `duplicate`, `conflict` or `rejected` with a code; returns server ids, codes and photo upload paths (D-024) | 3 |
| `GET /api/v1/sync/pull?since=<ts>` | Records the user may see that changed since the timestamp (5 minute overlap), the full list of visible farmer and farm ids for removals, assignments, published survey versions, own responses, reference data, and from Phase 4 soil samples with approved results, approved plans with items and calendar (plus the visible plan ids), own pest scans and the pest library when it changed; from Phase 5 the farm activities, expenses and harvests of the last 400 days, current news for the role and the published learning resources when they changed; at most 5,000 rows per table with `truncated` (D-024) | 3 |
| `rpc publish_survey(survey_id)` | Freeze the draft version and publish (database function, called by the dashboard through Supabase; also `survey_draft`, `set_assignment_status`, `review_response`) | 3 |
| `rpc move_sample(sample_id, to_status, note, lab_id)` | Lab workflow step with history and audit: dispatch, recall, receive, start, verify, approve, send back (D-033) | 4 |
| `POST /api/v1/import/soil-results` | Lab results from Excel or CSV by Sample ID, validate then commit, row-level errors | 4 |
| `/print/soil-report/:id` | Printable soil report page; the browser saves it as PDF (D-036) | 4 |
| `POST /api/v1/recommendations` | Runs the fertilizer calculator on approved results, drafts the explanation (AI or template) and saves the plan for review through `rpc create_recommendation` (D-035) | 4 |
| `rpc decide_recommendation(id, decision, note)` | Approve, reject or reopen (Agronomist); edits are direct table updates logged as reviews | 4 |
| `POST /api/v1/pest-scans/:id/diagnose` | AI diagnosis of an uploaded scan photo against the active library; low confidence or no provider sends it to review | 4 |
| `rpc review_pest_scan(scan_id, library_id, note)` | Agronomist confirms or corrects a scan | 4 |
| `rpc set_calendar_done(entry_id, done, at)` | Farmer ticks a calendar task of an approved plan (also through sync push) | 4 |
| `rpc live_walk_push(id, points, lat, lng, accuracy, status, farmer_id)` | Phone sends a boundary walk in progress when live walks are on; `live_walk_end` removes it (D-043) | 5 |
| `rpc irrigation_providers()` | Service providers a schedule can be given to; providers record runs in `irrigation_runs` | 5 |
| `rpc dealers_near(lat, lng, limit)` | Active agro-dealers by distance from a point (FR-FIN-08) | 5 |
| `rpc place_order(farmer_id, dealer_id, items, payment_method, fulfilment, notes, client_uuid)` | Order with prices taken from the dealer's catalogue; idempotent on `client_uuid`. The dealer moves it on by updating `orders.status` (placed, accepted or rejected, prepared, completed), checked by a trigger; `rpc cancel_order(order_id)` for the buyer | 5 |
| `rpc request_linkage(provider_id, farmer_code, purpose, message)` | Institution asks a farmer to share their data; `apply_to_provider` is the farmer's side; `decide_linkage(id, decision, note)` consents, declines, revokes or withdraws (D-047) | 5 |
| `rpc support_agents()` | Staff a support ticket can be assigned to | 6 |
| `rpc dashboard_stats(from, to)` | Reports page figures and charts over a date range, under the caller's RLS | 6 |
| `/print/report/:dataset?<list filters>&title=` | Printable table of any exportable list (up to 2,000 rows); the browser saves it as PDF. Saved reports in `saved_reports` run through this and the export route (D-050) | 6 |
| `rpc dashboard_summary()` | Dashboard home figures (counts, by region, crop, month, review status) under the caller's RLS; built in Phase 3, extended with soil and finance figures later (D-032) | 3 |

## AI adapter

`web/src/lib/ai` (server only, D-035):

```ts
explainPlan(input: ExplanationInput, userId: string, subjectId?: string): Promise<AiResult<string>>;
diagnosePhoto(image: { data: string; mediaType }, input: { crop; library }, userId: string, scanId: string): Promise<AiResult<Diagnosis>>;
type AiResult<T> = { status: "ok"; value: T } | { status: "unavailable"; reason: "disabled" | "rate_limited" | "error" | "refused" };
```

The provider is selected by `AI_TEXT_PROVIDER` / `AI_VISION_PROVIDER`
(`anthropic` or `none`) with `AI_MODEL` and `ANTHROPIC_API_KEY`. Answers are
structured and checked against a schema; the diagnosis may only name codes
from the active library. Without a provider every feature still works: the
explanation comes from a template and scans go to an agronomist. Prompts contain agronomic facts only (crop,
nutrient values, products), never names, phones or GPS. Every call is logged
with provider, model, latency, token counts and outcome.

## Maintenance mode

While a Super Admin has maintenance mode on (D-041), every `/api/v1` endpoint
except `/health` answers other callers with:

```json
HTTP 503
{ "error": { "code": "maintenance", "message": "<message set by the Super Admin, or a standard text>" } }
```

The Android app shows a maintenance notice and keeps its outbox until a later sync.
