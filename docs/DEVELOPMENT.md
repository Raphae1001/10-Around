# Development

Technical guide for working on 10 Around. Internal code name: `minyannow` (package, bundle ID).

## Stack

| Layer       | Tech                                                                            |
| ----------- | ------------------------------------------------------------------------------- |
| Frontend    | React + TypeScript + Vite                                                       |
| Routing     | TanStack Router (+ TanStack Start for web SSR)                                  |
| UI          | Tailwind CSS, custom components, lucide-react                                   |
| i18n        | i18next — 14 languages (en, fr, he, es, ru, pt, de, it, yi, ar, nl, pl, uk, ro) |
| Maps        | Google Maps (`@vis.gl/react-google-maps`) + MarkerClusterer                     |
| Backend     | Supabase (Postgres + RLS, Realtime, Edge Functions)                             |
| Mobile      | Capacitor 8 (iOS + Android)                                                     |
| Web hosting | Vercel                                                                          |

Two build targets:

- **Web**: `npm run build` → SSR output.
- **Mobile**: `npm run build:mobile` → static SPA in `dist-mobile/`, loaded by Capacitor from disk (no remote `server.url`).

Brand color: `#1f95bc` (brand blue), defined in `src/lib/brand.ts`.

## Requirements

- Node 18+ and npm
- A Supabase project
- A Google Maps browser key
- iOS: macOS + Xcode · Android: Android Studio + JDK

## Configuration

`.env` is not committed. Copy `.env.example` to `.env` and fill in the values (Supabase URL and keys, app URL `VITE_APP_URL`, Google Maps key).

> The Google Maps browser key ships in the bundle: restrict it by HTTP referrer / bundle ID.
> The Supabase service role key is secret: server side only, never in the client.

## Run locally

```bash
npm install
npm run dev        # http://localhost:5173
npm run lint
npm test
npx tsc --noEmit
```

## Database (Supabase)

Migrations live in `supabase/migrations/`, Edge Functions in `supabase/functions/`.

```bash
npx supabase db push --linked
npx supabase gen types typescript --linked > src/integrations/supabase/types.ts
npx supabase functions deploy <function-name>
```

v2 rollout order: apply `20261224120000` → `20261224123000`, deploy the `notify-minyan-reminder` function, then apply `20261224124000_schedule_reminder_cron.sql` (it starts the every-minute reminder job). Until the v2 migrations are applied the app keeps working: minyan creation falls back to the v1 RPC path, and the history / people-around sections are hidden.

Main tables: `profiles`, `minyanim`, `minyan_participants`, `minyan_confirmations`, `member_presence` (coarse ~1 km area, never exact GPS), `chat_threads` / `chat_thread_members` / `chat_messages`, `content_reports`, `user_blocks`, `user_push_tokens`.

RLS is enabled on every table. Location counts go through `SECURITY DEFINER` RPCs with a fixed `search_path`.

### Product rules

- A minyan is complete at 10 people.
- People around = a number only, within 1 km; under 3 it shows "fewer than 3". Positions are never shown.
- A new street minyan is blocked if another one exists within 200 m at the same time.
- You cannot join two minyanim starting less than 30 minutes apart (enforced in the database too).
- Street and scheduled minyanim end 10 minutes after their start; expired rows are kept 24 h. Your history stays.
- Scheduled minyanim: push reminder 10 minutes before, plus "Add to calendar".
- Share links show the city only.
- Trips (stays) never appear on the map, only in Planned.

## Build & deploy

**Web** — `npm run build`, deployed through the Vercel integration on `main`.

**iOS**

```bash
sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
npm run cap:ios    # build:mobile + sync + open Xcode
```

In Xcode, set your signing team on the **App** target, pick a device, Run.

**Android**

```bash
npm run cap:android
```

## Project structure

```
src/
  routes/            # screens (TanStack Router, file-based)
  components/        # shared UI
  hooks/             # data hooks (minyanim, presence, blocks, ...)
  lib/               # brand, geo, feature flags, rules, helpers
  i18n/locales/      # 14 languages
  integrations/supabase/
supabase/
  migrations/        # versioned SQL schema
  functions/         # edge functions
ios/ android/        # Capacitor native projects
docs/                # this guide + README screenshots
```

Hidden prototype screens are gated by `LEGACY_SCREENS_ENABLED` in `src/lib/feature-flags.ts`.

## npm scripts

| Script                 | Purpose                                   |
| ---------------------- | ----------------------------------------- |
| `npm run dev`          | Web dev server                            |
| `npm run build`        | Web build (SSR)                           |
| `npm run build:mobile` | SPA build for Capacitor                   |
| `npm run cap:sync`     | build:mobile + `cap sync`                 |
| `npm run cap:ios`      | build:mobile + sync + open Xcode          |
| `npm run cap:android`  | build:mobile + sync + open Android Studio |
| `npm run lint`         | ESLint                                    |
| `npm test`             | Vitest                                    |

## More docs

`NATIVE_SETUP.md`, `IOS_READINESS.md`, `TESTFLIGHT_GUIDE.md`, `ANDROID_READINESS.md`, `STORE_COMPLIANCE.md`.
