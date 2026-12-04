# Hyalotech Android app

Offline-first field app for field officers: assignments, farmer and farm
registration (GPS point, boundary walking, photos), survey filling and sync.
Expo SDK 58 (React Native, TypeScript, Expo Router).

## Layout

| Path | What it holds |
|---|---|
| `src/app/` | Screens (Expo Router: every file is a route) |
| `src/components/` | UI kit, icons, question inputs, signature pad |
| `src/lib/db.ts` | SQLite schema and migrations |
| `src/lib/repo.ts` | Local reads and writes; every write also queues an outbox item |
| `src/lib/sync.ts`, `sync-engine.ts` | Push, photo upload and pull (see docs/decisions.md D-024) |
| `src/lib/shared/` | Generated copies of web modules. Do not edit; run `node scripts/sync-shared.mjs` from the repo root |
| `src/i18n/` | English and Swahili strings (identical keys, checked by `scripts/check-rules.mjs`) |

## Setup (Git Bash)

```bash
cd mobile
npm install
cp .env.example .env.local
# Fill in EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY and EXPO_PUBLIC_API_URL.
# On a phone, use the computer's LAN address, not localhost, for example:
# EXPO_PUBLIC_SUPABASE_URL=http://192.168.1.20:54321
# EXPO_PUBLIC_API_URL=http://192.168.1.20:3000
```

Only public values belong in `.env.local`: everything prefixed
`EXPO_PUBLIC_` is compiled into the app. Never put a service key here.

## Run on a phone or emulator

The app uses native modules (SQLite, camera, location), so it runs in a
development build, not in Expo Go. You need Android Studio (SDK and an
emulator) or a phone with USB debugging on.

```bash
npx expo run:android      # builds, installs and starts the app
npx expo start            # later runs: start the bundler only
```

For the web dashboard to accept requests from the phone, start it on all
interfaces: `cd ../web && npm run dev -- -H 0.0.0.0`.

## Checks

```bash
npm run check             # typecheck and sync engine tests
npx expo-doctor           # dependency and config checks
npx expo export --platform android   # confirms the JS bundle builds
```

## Release builds (EAS)

```bash
npx eas-cli@latest login
npx eas-cli@latest build:configure
npx eas-cli@latest build --platform android --profile preview      # APK for testing
npx eas-cli@latest build --platform android --profile production   # AAB for Play Store
```

Set the three `EXPO_PUBLIC_*` values as EAS environment variables for each
profile. Signing keys are managed by EAS; record the account in the secure
handover document, never in this repository.

## Adding packages

Always use `npx expo install <package>` so versions match SDK 58. The
`.npmrc` file is required (see docs/decisions.md D-029).
