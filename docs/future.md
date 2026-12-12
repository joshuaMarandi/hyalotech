# Future ideas (outside the current contract)

Recorded so they are not lost. None of these are built in this phase.

- iOS app from the same Expo codebase (API already versioned).
- IoT soil sensor ingestion endpoint under `/api/v2/sensors`.
- Online payments (mobile money) for marketplace orders.
- SMS / USSD channel for farmers without smartphones.
- Weather data per farm for the application calendar.
- Offline map tile packs for field officers in remote areas.

## Invite users by email
When SMTP is configured, add "send invitation" next to the initial password
option on the Add user dialog (D-017), using Supabase Auth invite links.

## Server-side farm map tiles
Above about 10,000 located farms per view, serve clusters from the database
(vector tiles or a clustering RPC) instead of loading all points (D-022).

## Background sync on Android
Sync now runs while the app is open (on reconnect, on return to the app,
every five minutes and after each save). A background task
(expo-background-task) could send queued work while the phone is locked.

## Map on the Android farm screen
The walked boundary is drawn as an outline without map tiles so it works
offline. A satellite map underneath needs a tile provider and, for remote
areas, offline tile packs (see above).

## Surveys without an assignment
The app fills surveys from assignments. Officers could also start any
published survey on their own if the client wants ad hoc data collection.

## Survey drafts on the phone
A survey is saved when submitted; leaving halfway asks before discarding.
Saving half-filled interviews as drafts would help with long surveys.

## Soil reports in bulk
Server-side PDF generation to print or send many soil reports at once,
with the company letterhead, alongside the Phase 6 report builder.

## Lab instrument files
Import results straight from the export format of each laboratory's
instruments, mapped once per lab, instead of the Hyalotech template.

## SMS reminders for farmers without smartphones
Send calendar reminders by SMS for farmers who do not use the app, through
an SMS gateway chosen by the client.

## Offline diagnosis on the phone
A small on-device model for the most common pests, so a first answer is
available without a connection. Needs a labelled photo set from the field.

## Scan photo collection for training
With farmer consent, keep confirmed and corrected scans as a labelled set
to measure and improve diagnosis accuracy for Tanzanian crops.

## Reducing-balance loan schedules
Loans now use flat interest (D-048). Add reducing-balance and grace-period
schedules with a repayment plan per instalment, if lenders ask for them.

## Report builder with column choice and charts
Saved reports keep a list's filters and sort and download every column.
Picking columns, grouping and a chart per saved report can come later.
