# Developer guide

Setup, database, native builds and releases. For what the app does and how it is built, start with the [README](../README.md).

The internal name is `minyannow`: you will see it in the bundle ID (`com.raphaelkalfon.minyannow`) and in the Xcode project.

## Two builds, one codebase

| | Web | iOS and Android |
| --- | --- | --- |
| Command | `npm run build` | `npm run build:mobile` |
| Config | `vite.config.ts` | `vite.mobile.config.ts` |
| Output | Server-rendered app for Vercel | Static app in `dist-mobile/`, bundled by Capacitor |

Three things to keep as they are:

- **No `server.url` in `capacitor.config.ts`.** The app must load its own files; Apple rejects apps that only wrap a website.
- **No `index.html` at the root.** The mobile build uses `index.mobile.html`; a root file would break the web build.
- **Two separate Vite configs.** The web one renders on the server, the mobile one cannot.

## Configuration

Copy `.env.example` to `.env`. Every `VITE_` value ends up in the app that users download, so none of them can be a secret. Restrict the Google Maps key in Google Cloud.

In Supabase, under Authentication → URL Configuration:

- **Site URL:** the production web address.
- **Redirect URLs:** `<web address>/**` and `http://localhost:5173/**`.

Edge Functions read their secrets from Supabase (`npx supabase secrets set NAME=value`):

| Secret | Used for |
| --- | --- |
| `APNS_AUTH_KEY`, `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_TOPIC`, `APNS_ENV` | Push notifications |
| `RESEND_API_KEY`, `MODERATION_EMAIL_FROM`, `MODERATION_EMAIL_TO` | E-mail sent when someone reports content |

## Checks

GitHub Actions runs these on every pull request and on `main`:

```bash
npx tsc --noEmit
npm run lint
npm test
npm run build
npm run build:mobile
```

The iPhone interface tests are in `ios/App/AppUITests`. They sign in as a guest in a simulated, remote location, never publish a minyan, and delete the guest account at the end. Run them from Xcode, after `npx cap sync ios`.

## Database

The schema, the security rules and the scheduled jobs are in `supabase/migrations`, the functions in `supabase/functions`.

```bash
npx supabase db push --linked
npx supabase functions deploy <name>
npx supabase gen types typescript --linked > src/integrations/supabase/types.ts
```

Never edit or delete a migration that has already been applied: add a new one.

| Table | Content |
| --- | --- |
| `profiles` | Name, language, preferences |
| `minyanim`, `minyan_participants`, `minyan_confirmations` | Minyanim and who takes part |
| `minyan_history` | Each person's history, kept after a minyan is deleted |
| `member_presence` | Approximate area (about 1 km) of members who turned on nearby alerts |
| `chat_threads`, `chat_thread_members`, `chat_messages` | Group chats |
| `content_reports`, `user_blocks` | Moderation |
| `user_push_tokens` | Devices that receive notifications |

Row-level security is on for every table.

### Product rules

- A minyan is complete at 10 people. Everyone then gets 10 minutes to arrive.
- It ends 10 minutes after its start time, and is deleted 24 hours later. History stays.
- A new minyan is refused when another one exists within 200 m at the same time.
- You cannot join two minyanim that start less than 30 minutes apart.
- Planned minyanim send a reminder 10 minutes before.
- Trips appear in Planned only, never on the map.
- Guest accounts are deleted after 5 days without activity, other accounts after 1 year.

## Releases

**Web.** Vercel deploys `main` automatically.

**iOS.** Xcode Cloud builds `main` and sends it to TestFlight. `ios/App/ci_scripts/ci_post_clone.sh` installs the dependencies and builds the app files first. To build on your Mac:

```bash
npm run cap:ios
```

**Android.** Not published yet. `npm run cap:android` opens the project in Android Studio. Before a first release, put the signing key fingerprints in `public/.well-known/assetlinks.json` so links open the app, then build a signed bundle with `./gradlew bundleRelease`.

### App Review demo

`supabase/app-review/setup.sql` creates the review account and sample content that only this account can see. `revert.sql` removes the content after the review. Both are run by hand in the Supabase SQL editor; the steps are at the top of each file. Never commit the password.
