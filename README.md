<p align="center">
  <img src="public/logo/logo-10.png" alt="10 Around logo" width="112" />
</p>

<h1 align="center">10 Around</h1>

<p align="center"><strong>From "we need a minyan" to ten people who show up.</strong></p>

<p align="center">
  <a href="https://apps.apple.com/app/id6802715768"><img src="https://developer.apple.com/assets/elements/badges/download-on-the-app-store.svg" alt="Download on the App Store" height="44" /></a>
</p>

<p align="center">
  <a href="https://github.com/Raphae1001/10-Around/actions/workflows/ci.yml"><img src="https://github.com/Raphae1001/10-Around/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status" /></a>
</p>

A minyan is the quorum of ten needed for Jewish communal prayer. Away from home or between fixed prayer times, finding one is uncertain. 10 Around shows the minyanim near you, lets you start one where you are, and tells you whether it is really going to happen.

It runs on iPhone and on the web from a single codebase, in 14 languages including Hebrew, Yiddish and Arabic (right to left).

## The app

| Map | Minyanim | Start a minyan |
| :---: | :---: | :---: |
| <img src="docs/screenshots/map.png" width="240" alt="Map with nearby minyanim showing 7/10 and 4/10, and 23 people around" /> | <img src="docs/screenshots/minyanim.png" width="240" alt="Minyanim tab with live minyanim to join and personal history" /> | <img src="docs/screenshots/start.png" width="240" alt="Form to start a minyan: place, prayer, time and number of people" /> |
| Each pin shows how many of the ten are there. | What is live near you, and your own history. | Place and prayer are filled in for you. |

| Join | Plan ahead | Profile |
| :---: | :---: | :---: |
| <img src="docs/screenshots/minyan.png" width="240" alt="Minyan details, 7 of 10 present, with the ready now button" /> | <img src="docs/screenshots/planned.png" width="240" alt="Planned minyanim and trips abroad" /> | <img src="docs/screenshots/profile.png" width="240" alt="Profile with statistics, badges and invite friends" /> |
| Say you are ready now, or that you will wait. | Schedule a minyan or announce a trip abroad. | Your stats, badges and backup mode. |

<sub>Screenshots use sample data.</sub>

## From interest to attendance

1. **Start.** Anyone opens a minyan. People nearby who turned on alerts are notified.
2. **Commit.** Each participant says "I'm ready now" or "I'll wait instead".
3. **Confirm.** When ten are ready, everyone has 10 minutes to arrive. If the time passes without ten, the organizer decides.
4. **Follow up.** Participants say whether they made it, which builds a trust score.

## Features

- **Live map** of minyanim, with the count out of ten and a compass that points to Jerusalem.
- **Start or schedule** a minyan. Two minyanim cannot be opened at the same place and time.
- **Guest mode**: use the app without creating an account.
- **Notifications** when a minyan starts nearby, and ten minutes before one you planned.
- **Trips abroad**: find other travelers in the same city on the same dates.
- **Group chat** for each minyan and each city.
- **Zmanim** (prayer times) computed for your location.
- **Sharing** with a link preview, and "Add to calendar".
- **Safety**: report, block, message filtering, and account deletion inside the app.

## Privacy

Location is the sensitive part of this app, so it is limited by design:

- **People are never placed on the map.** Only minyan meeting points are.
- **You see a number, not positions.** It covers people within about 1 km, and below three it only says "fewer than 3".
- **Stored location is approximate.** For nearby alerts the database keeps an area of about 1 km, not GPS coordinates.
- **Names are hidden by default** from other members, unless you choose to show yours.
- **Shared links** show the city, never the address.

## How it is built

```mermaid
flowchart LR
  subgraph client["One React codebase"]
    web["Web<br/>server-rendered, Vercel"]
    ios["iOS<br/>bundled app, Capacitor"]
  end
  subgraph supabase["Supabase"]
    db[("Postgres<br/>row-level security, SQL functions")]
    rt["Realtime"]
    fn["Edge Functions"]
    cron["Scheduled jobs"]
  end
  maps["Google Maps"]
  apns["Apple Push Notifications"]
  client --> db
  rt --> client
  db --> rt
  cron --> db
  db --> fn --> apns --> ios
  client --> maps
```

| | |
| --- | --- |
| **App** | React 19, TypeScript, Vite, TanStack Router and Start, Tailwind CSS 4, i18next |
| **iOS** | Capacitor 8, Swift Package Manager, Xcode Cloud to TestFlight |
| **Backend** | Supabase: Postgres, Auth, Realtime, Edge Functions |
| **Quality** | TypeScript, ESLint, Vitest, XCUITest, GitHub Actions |

Some choices worth knowing:

- **Key rules live in the database.** Head counts, end times, the gap between two minyanim you join, and who can read what are enforced in Postgres, not only in the app.
- **The iOS app is not a website in a frame.** It loads its own bundled files and uses native location, push, haptics, sharing and Sign in with Apple.
- **Translations are tested.** A test fails if a language misses a key, or if the code uses a key that does not exist.

## Run it locally

You need Node 22 or later, a Supabase project and a Google Maps browser key.

```bash
git clone https://github.com/Raphae1001/10-Around.git
cd 10-Around
npm install
cp .env.example .env   # then fill in your keys
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the web app locally |
| `npm test` | Run the unit tests |
| `npm run lint` | Check the code style |
| `npm run build` | Build the web app |
| `npm run cap:ios` | Build the app and open it in Xcode |

Database, native builds and releases are covered in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Project structure

```
src/
  routes/           one file per screen
  components/       shared interface parts
  hooks/            live data: minyanim, people around, history
  lib/              rules and helpers, with their tests
  i18n/locales/     14 languages
supabase/
  migrations/       database schema, rules and scheduled jobs
  functions/        push notifications, reports, account deletion
ios/  android/      native projects
docs/               developer guide and screenshots
```

The Android project is in the repository but is not published yet.

---

<p align="center"><sub>© 10 Around. All rights reserved.</sub></p>
