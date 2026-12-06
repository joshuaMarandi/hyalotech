# Entity relationship diagram

Every table has `id`, `created_at`, `updated_at`, and where users create rows,
`created_by` and `deleted_at` (soft delete). RLS is enabled on every table.
Diagrams are split by domain for readability. Only key columns are shown;
the migrations in `supabase/migrations` are the source of truth.

Status: tables marked (P1) exist after Phase 1. Others are created in the
phase that needs them.

## Access and geography

```mermaid
erDiagram
  auth_users ||--|| profiles : "has (P1)"
  roles ||--o{ profiles : "assigned (P1)"
  roles ||--o{ role_permissions : grants
  permissions ||--o{ role_permissions : "granted by"
  regions ||--o{ districts : "contains (P1)"
  districts ||--o{ wards : "contains (P1)"
  wards ||--o{ villages : "contains (P1)"
  regions ||--o{ profiles : "home region (P1)"
  profiles ||--o{ audit_logs : "actor (P1)"

  roles { smallint id PK; text key UK; text name; bool is_system }
  permissions { int id PK; text module; text submodule; text action }
  role_permissions { smallint role_id FK; int permission_id FK; text scope "own|assigned|region|all"; bool admin_editable }
  profiles { uuid id PK; text full_name; citext email; text phone; smallint role_id FK; smallint region_id FK; text language; text avatar_path; jsonb notification_prefs; bool is_active }
  audit_logs { bigint id PK; text table_name; text record_id; text action; uuid actor_id; jsonb old_data; jsonb new_data }
  regions { smallint id PK; text code UK; text name }
  districts { int id PK; smallint region_id FK; text name }
  wards { int id PK; int district_id FK; text name }
  villages { int id PK; int ward_id FK; text name }
```

## People and land

```mermaid
erDiagram
  profiles ||--o| field_officers : "is"
  field_officers ||--o{ officer_assignments : has
  farmers ||--o{ officer_assignments : "assigned to"
  profiles ||--o| farmers : "login for"
  villages ||--o{ farmers : "lives in"
  farmers ||--o{ farm_plots : owns
  farm_plots ||--o{ farm_photos : has

  farmers { uuid id PK; text farmer_code UK "HF-F-000001"; uuid client_uuid UK; uuid profile_id FK; text full_name; text phone; text gender; int village_id FK; text[] crops; text language; text photo_path }
  field_officers { uuid id PK; uuid profile_id FK; smallint region_id FK; text employee_no }
  officer_assignments { uuid id PK; uuid officer_id FK; uuid farmer_id FK; date starts_on; date ends_on }
  farm_plots { uuid id PK; text farm_code UK "HF-P-000001"; uuid client_uuid UK; uuid farmer_id FK; text crop; numeric size_ha; numeric lat; numeric lng; jsonb boundary "GeoJSON or geometry"; text ownership }
  farm_photos { uuid id PK; uuid farm_id FK; text storage_path; timestamptz taken_at }
```

## Surveys

Survey definitions are versioned JSON (sections, questions, conditions);
a published version is frozen. Answers are one jsonb object per response,
keyed by question id (D-023).

```mermaid
erDiagram
  surveys ||--o{ survey_versions : versions
  surveys ||--o{ survey_assignments : "assigned as"
  field_officers ||--o{ survey_assignments : receives
  farmers |o--o{ survey_assignments : "visit or survey of"
  survey_versions ||--o{ survey_responses : "answered in"
  survey_assignments |o--o{ survey_responses : produces
  farmers |o--o{ survey_responses : about
  farm_plots |o--o{ survey_responses : about
  profiles ||--o{ sync_events : "pushes from a device"

  surveys { uuid id PK; text title; text title_sw; text status "draft, published, closed"; uuid current_version_id FK }
  survey_versions { uuid id PK; uuid survey_id FK; int version; jsonb definition "sections, questions, show_if"; timestamptz published_at "null while draft" }
  survey_assignments { uuid id PK; text kind "survey or visit"; uuid survey_id FK; uuid officer_id FK; smallint region_id FK; uuid farmer_id FK; int target_count; date due_on; text status }
  survey_responses { uuid id PK; uuid client_uuid UK; uuid version_id FK; uuid assignment_id FK; uuid farmer_id FK; uuid farm_id FK; jsonb answers; numeric lat; numeric lng; text validation_status "pending, valid, needs_correction"; text review_note; timestamptz submitted_at }
  sync_events { bigint id PK; uuid profile_id FK; text device_id; text table_name; uuid client_uuid; text operation; text result; text error_code; jsonb conflict }
```

Photos and signatures are files in the private `survey-media` bucket at
`<response client_uuid>/<question id>.jpg|png`; the answer holds that path.

## Soil and recommendations

Built in Phase 4 (migrations 0012 to 0015). There is no stored report table:
the soil report is rendered from `soil_results` and `crop_requirements` on
screen and on the print page (D-036).

```mermaid
erDiagram
  labs ||--o{ lab_members : employs
  labs ||--o{ soil_samples : analyses
  farm_plots ||--o{ soil_samples : sampled
  soil_samples ||--o{ sample_status_history : moves
  soil_samples ||--o| soil_results : "analysed as"
  soil_samples ||--o{ recommendations : basis
  crop_requirements }o--|| crops : "thresholds for"
  recommendations ||--o{ recommendation_items : lists
  fertilizer_products ||--o{ recommendation_items : uses
  recommendations ||--o{ application_calendar : schedules
  recommendation_items ||--o| application_calendar : "due as"
  recommendations ||--o{ recommendation_reviews : reviewed

  labs { smallint id PK; text name UK; smallint region_id FK; text phone; citext email; bool is_active }
  lab_members { smallint lab_id PK; uuid profile_id PK }
  soil_samples { uuid id PK; text sample_code UK "HF-S-000001"; uuid client_uuid UK; uuid farm_id FK; uuid farmer_id FK; date sampled_on; int depth_cm; numeric lat; numeric lng; text photo_path; text status "collected to approved"; smallint lab_id FK; uuid collected_by; timestamptz deleted_at }
  sample_status_history { bigint id PK; uuid sample_id FK; text from_status; text to_status; text note; uuid changed_by; timestamptz changed_at }
  soil_results { uuid id PK; uuid sample_id FK "unique"; numeric ph; numeric organic_matter_pct; numeric nitrogen_pct; numeric phosphorus_mgkg; numeric potassium_cmolkg; numeric calcium_cmolkg; numeric magnesium_cmolkg; numeric cec_cmolkg; numeric ec_dsm; jsonb micronutrients; text texture; date analysed_on; text lab_reference }
  crop_requirements { uuid id PK; text crop FK; text parameter; text unit; numeric deficient_below; numeric optimal_min; numeric optimal_max; text apply_nutrient; numeric apply_deficient; numeric apply_low; numeric apply_optimal; numeric apply_high }
  fertilizer_products { uuid id PK; text name UK; text brand "Hyalofert or generic"; text kind "fertilizer|foliar|lime|organic"; text stage; text unit; numeric pack_size; jsonb composition; bool is_preferred; bool is_active }
  recommendations { uuid id PK; text rec_code UK "HF-R-000001"; uuid farm_id FK; uuid sample_id FK; text crop; numeric area_ha; date planting_date; text language; jsonb engine; text ai_status; text ai_draft; text explanation; text status "draft|in_review|approved|rejected"; uuid approved_by; timestamptz approved_at }
  recommendation_items { uuid id PK; uuid recommendation_id FK; uuid product_id FK; text product_name; text stage; int day_offset; numeric rate_per_ha; text unit; numeric total_quantity; text method }
  application_calendar { uuid id PK; uuid recommendation_id FK; uuid item_id FK; date due_on; text activity; timestamptz done_at; timestamptz reminded_at }
  recommendation_reviews { bigint id PK; uuid recommendation_id FK; text action "generated|edited|approved|rejected|reopened"; text note; jsonb changes; uuid reviewer_id }
```

Photos of the sampling site are in the private `soil-photos` bucket at
`<sample client_uuid>/site.jpg`.

## Crop protection

```mermaid
erDiagram
  pest_library ||--o{ pesticide_targets : "controlled by"
  pesticides ||--o{ pesticide_targets : controls
  farmers ||--o{ pest_scans : "scan for"
  farm_plots ||--o{ pest_scans : scanned
  pest_library ||--o{ pest_scans : "AI top match"
  pest_library ||--o{ pest_scans : "final diagnosis"

  pest_library { uuid id PK; text code UK; text kind "pest|disease|deficiency"; text name_en; text name_sw; text scientific_name; text[] crops; text symptoms_en; text symptoms_sw; text prevention_en; text prevention_sw; text control_en; text control_sw; bool is_active }
  pesticides { uuid id PK; text name UK; text active_ingredient; text formulation; text registration_no "TPHPA"; text rate; smallint phi_days; smallint rei_hours; text who_class; bool is_active }
  pesticide_targets { uuid pesticide_id PK; uuid library_id PK }
  pest_scans { uuid id PK; text scan_code UK "HF-P-000001"; uuid client_uuid UK; uuid farmer_id FK; uuid farm_id FK; text crop; text photo_path; jsonb candidates "up to 3 codes with confidence"; uuid top_library_id FK; numeric confidence; text ai_status; text status "pending|diagnosed|needs_review|confirmed|corrected"; uuid final_library_id FK; text review_note; uuid reviewed_by }
  ai_calls { bigint id PK; text kind "explanation|diagnosis"; text provider; text model; text outcome; int latency_ms; int input_tokens; int output_tokens; uuid subject_id; uuid user_id }
```

Scan photos are in the private `pest-scans` bucket at `<scan client_uuid>/photo.jpg`.
`ai_calls` holds no prompt text and no personal data.

## Farm management and finance

```mermaid
erDiagram
  farm_plots ||--o{ farm_activities : logs
  farm_plots ||--o{ irrigation_schedules : has
  farm_plots ||--o{ expenses : incurs
  farm_plots ||--o{ harvest_batches : yields
  harvest_batches ||--o{ sales : sold
  farmers ||--o{ loans : holds
  loans ||--o{ loan_repayments : repaid
  farmers ||--o{ season_budgets : plans

  farm_activities { uuid id PK; uuid farm_id FK; text type; date done_on; uuid recommendation_item_id FK; text notes }
  irrigation_schedules { uuid id PK; uuid farm_id FK; uuid provider_id; date scheduled_on; text status }
  expenses { uuid id PK; uuid farm_id FK; text season; text crop; text category; numeric amount_tzs; date spent_on }
  harvest_batches { uuid id PK; uuid farm_id FK; text season; text crop; numeric quantity_kg; date harvested_on }
  sales { uuid id PK; uuid batch_id FK; numeric quantity_kg; numeric price_tzs; date sold_on; text buyer }
  loans { uuid id PK; uuid farmer_id FK; text lender; numeric principal_tzs; date issued_on }
  loan_repayments { uuid id PK; uuid loan_id FK; numeric amount_tzs; date paid_on }
  season_budgets { uuid id PK; uuid farmer_id FK; text season; jsonb lines; numeric forecast_kg }
  price_references { uuid id PK; text item; text unit; numeric price_tzs; date effective_from; smallint region_id FK }
```

## Marketplace and financial services

```mermaid
erDiagram
  profiles ||--o| agro_dealers : "is"
  agro_dealers ||--o{ dealer_products : sells
  farmers ||--o{ orders : places
  agro_dealers ||--o{ orders : receives
  orders ||--o{ order_items : contains
  dealer_products ||--o{ order_items : "ordered as"
  profiles ||--o| financial_providers : "is"
  financial_providers ||--o{ financial_links : requests
  farmers ||--o{ financial_links : consents

  agro_dealers { uuid id PK; uuid profile_id FK; text business_name; numeric lat; numeric lng; int village_id FK }
  dealer_products { uuid id PK; uuid dealer_id FK; uuid product_id FK; numeric price_tzs; bool in_stock }
  orders { uuid id PK; uuid client_uuid UK; uuid farmer_id FK; uuid dealer_id FK; text status "placed|accepted|prepared|completed|cancelled"; text payment_method; text payment_status }
  order_items { uuid id PK; uuid order_id FK; uuid dealer_product_id FK; numeric quantity; numeric unit_price_tzs }
  financial_providers { uuid id PK; uuid profile_id FK; text institution }
  financial_links { uuid id PK; uuid provider_id FK; uuid farmer_id FK; text status "requested|consented|declined|revoked"; timestamptz consented_at }
```

## Knowledge and system

```mermaid
erDiagram
  trainings ||--o{ training_attendance : records
  support_tickets ||--o{ ticket_messages : thread
  profiles ||--o{ notifications : receives

  trainings { uuid id PK; text title; text audience; text venue; date held_on; text[] materials }
  training_attendance { uuid id PK; uuid training_id FK; uuid farmer_id; uuid profile_id; bool attended }
  learning_resources { uuid id PK; text kind "article|video|photo"; text title; text category; text body; text media_path }
  support_tickets { uuid id PK; uuid farmer_id; text channel; text subject; text status "open|in_progress|resolved" }
  ticket_messages { uuid id PK; uuid ticket_id FK; uuid author_id; text body }
  news_posts { uuid id PK; text title; text body; timestamptz published_at }
  notifications { uuid id PK; uuid profile_id FK; text kind; jsonb payload; timestamptz read_at }
  sync_events { uuid id PK; uuid device_id; uuid profile_id; text table_name; uuid client_uuid; text operation; text result; jsonb conflict }
  app_settings { text key PK; jsonb value }
```
