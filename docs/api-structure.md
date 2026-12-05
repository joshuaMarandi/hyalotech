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
| `GET /api/v1/export/:dataset?format=csv\|xlsx` | Exports for any list with its current filters (PDF in Phase 6) | 2 |
| `POST /api/v1/sync/push` | Mobile outbox batch (max 200 items, in order): farmers, farms, farm photos, survey responses, assignment status. Per item `applied`, `duplicate`, `conflict` or `rejected` with a code; returns server ids, codes and photo upload paths (D-024) | 3 |
| `GET /api/v1/sync/pull?since=<ts>` | Records the user may see that changed since the timestamp (5 minute overlap), the full list of visible farmer and farm ids for removals, assignments, published survey versions, own responses and reference data; at most 5,000 rows per table with `truncated` (D-024) | 3 |
| `rpc publish_survey(survey_id)` | Freeze the draft version and publish (database function, called by the dashboard through Supabase; also `survey_draft`, `set_assignment_status`, `review_response`) | 3 |
| `POST /api/v1/samples/:id/transition` | Lab status change with history | 4 |
| `POST /api/v1/samples/results/import` | Lab CSV import | 4 |
| `GET /api/v1/soil-reports/:id.pdf` | Soil health report PDF | 4 |
| `POST /api/v1/calculator/fertilizer` | Deterministic nutrient gap and product rates | 4 |
| `POST /api/v1/recommendations/generate` | Rule engine plus AI draft | 4 |
| `POST /api/v1/recommendations/:id/review` | Approve, reject or edit (Agronomist) | 4 |
| `POST /api/v1/pest-scans` | Upload image, get top 3 diagnoses | 4 |
| `GET /api/v1/dealers/nearby?farm_id=` | Dealers by distance | 5 |
| `POST /api/v1/orders/:id/transition` | Order status change | 5 |
| `POST /api/v1/reports/run` | Report builder query (dataset, columns, filters, grouping) | 6 |
| `rpc dashboard_summary()` | Dashboard home figures (counts, by region, crop, month, review status) under the caller's RLS; built in Phase 3, extended with soil and finance figures later (D-032) | 3 |

## AI adapter

```ts
interface TextDrafter {
  draftRecommendation(input: RecommendationFacts): Promise<{ explanation: string; calendarText: string[] }>;
}
interface ImageDiagnoser {
  diagnose(image: Uint8Array, crop: string): Promise<Array<{ label: string; confidence: number }>>;
}
```

Implementations are selected by `AI_TEXT_PROVIDER` / `AI_VISION_PROVIDER` and
their model and key env vars. Prompts contain agronomic facts only (crop,
nutrient values, products), never names, phones or GPS. Every call is logged
with provider, model, latency, token counts and outcome.
