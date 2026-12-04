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
