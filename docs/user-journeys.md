# User journeys

Each journey lists the steps, the platform and the screens involved. They are
the basis for the UAT script in Phase 7.

## J1 Super Admin sets up the company (web)

1. Signs in. Lands on the management dashboard.
2. Opens Settings > Roles and Permissions. Opens a role in a Dialog, ticks
   actions (view, create, edit, delete, approve, export) per module and sets
   scope (own, assigned, region, all). Marks which rows Admin may change.
3. Opens Users. Creates a user in a Dialog (name, email, phone, role, region).
   The user receives an invitation email.
4. Opens Field Officers. Assigns a region and farmers to an officer.
5. Every change appears in Audit Log with old and new values.

## J2 Field officer registers a farmer and farm offline (Android)

1. Signs in once while online. The app downloads assigned farmers, farms,
   surveys and lookups.
2. In the field without signal, the header shows "Offline - 0 pending".
3. Taps Farmers > Register. Steps: name and phone, location (region, district,
   ward, village), crops, photo. The farmer gets a temporary local reference.
4. Taps Add farm. Records crop and size, captures GPS point, walks the
   boundary (start, add points automatically every few metres, finish), takes
   photos. Header now shows "Offline - 2 pending".
5. Back in coverage, sync runs automatically. Server assigns `HF-F-000123` and
   `HF-P-000210`. Photos upload afterwards. Header shows "Online".

## J3 Field officer completes assigned surveys (Android)

1. Opens Assignments: list of surveys and visits with due dates and status.
2. Picks a farmer, starts the survey. One question per step for long surveys;
   conditional questions appear only when their rule is met.
3. Required answers and formats are validated before saving.
4. Submits. Response queued in outbox, synced later. Status becomes Submitted.
5. Supervisor reviews responses on the web and marks Valid or Needs Correction.

## J4 Soil sample to approved recommendation

1. (A) Field officer creates a sample for a farm: date, depth, GPS, photo.
   Server assigns `HF-S-000045`. Status Collected.
2. (W) Admin marks Dispatched to a lab. Lab Technician marks Received, then
   In Analysis.
3. (W) Lab Technician enters results by form or imports CSV. Status Results
   Uploaded. Agronomist checks and marks Verified, then Approved.
4. (W) System generates the soil health report: each nutrient against the crop
   thresholds with Deficient, Low, Optimal, High badges.
5. (W) Agronomist opens Recommendations > Generate. The rule engine calculates
   gaps, products, rates and timing; the AI drafts the explanation and
   calendar wording. Agronomist edits and approves in a Dialog. Edits and
   approver recorded.
6. (A) Farmer receives a notification, sees the plan and calendar, and gets
   reminders before each application.

## J5 Farmer scans a sick plant (Android)

1. Farmer opens Scan, takes a photo of a maize leaf.
2. Backend returns top 3 candidates with confidence, description and crop
   protection advice from the reference database.
3. Below the confidence threshold, the result is labelled Low confidence and a
   button sends it to an agronomist. Scan saved to the farm.

## J6 Farmer orders inputs from a nearby dealer (Android and web)

1. Farmer opens Marketplace. Dealers are sorted by distance from the farm GPS.
2. Adds products to an order and submits. Payment method recorded (cash,
   mobile money) with status Unpaid.
3. (W/A) Dealer accepts, prepares, completes. Farmer sees status changes.
4. Dealer records payment status Paid on completion.

## J7 Farmer tracks a season (Android)

1. Logs activities (planting, weeding, spraying) with dates and photos.
2. Records expenses by category and harvest batches. Records sales.
3. Dashboard shows profit and loss per crop and season, and a next-season
   forecast and budget.

## J8 Management reviews performance (web)

1. Management Viewer signs in. Read-only dashboard: stat cards and charts.
2. Filters by date range and region.
3. Opens Reports, runs Soil Health Summary, exports to PDF and Excel.

## J9 Farmer asks for help

1. (A) Farmer taps Support: Call, WhatsApp or Email.
2. (W) Staff log the request as a ticket, reply in a Dialog, move status from
   Open to In Progress to Resolved.
