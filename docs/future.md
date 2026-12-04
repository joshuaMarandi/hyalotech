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
