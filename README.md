# Dobar Komšija

A mobile web app for a waste pickup business in Kragujevac, Serbia. The worker sees every client on a map, gets today's stops in the best driving order, marks each pickup as done, and keeps a full history. It's in daily use by a real local business.

The app's interface is in Serbian. The full developer docs, in Serbian, are in [README.sr.md](README.sr.md).

![Screenshot](docs/screenshot.png)
<!-- Add a screenshot of the map and today's route here -->

## What it does

- **Clients:** households and businesses with address, floor, entrance, entry code, phone and notes. The address is turned into a map pin automatically, and the pin can be moved by hand.
- **Today's route:** stops are ordered for driving from the worker's live GPS position, can be reordered by drag and drop, and open in Google Maps or Waze with one tap.
- **Pickup statuses:** picked up, skipped with a reason, no garbage, or cancelled by the client. Anything not done by the end of the day moves to the next day.
- **Schedules:** fixed weekdays per client, every N days, or one-off services like bulky waste or rubble.
- **Calendar and history:** a monthly view of how many clients are due each day, pickup totals per client, and stats per day, week and month with a CSV report.
- **Works offline:** today's route and status changes keep working without internet and sync when the connection is back.
- **Installable on the phone** as a PWA, with push reminders the day before an upcoming service.

## Tech

- Next.js 16 (App Router), React 19, TypeScript
- Supabase: Postgres with row-level security, Auth, pg_cron and Vault
- Tailwind CSS v4
- Leaflet with OpenStreetMap, Nominatim for addresses, OSRM for routes
- Service worker and Web Push for offline use and reminders
- Hosted on Vercel

## How to run it

1. Install the packages:
   ```
   npm install
   ```
2. Copy `.env.example` to `.env.local` and fill in your Supabase project URL and publishable key. The other values are only needed for push reminders.
3. Run the database migrations in `supabase/migrations/` in order.
4. Create a user in the Supabase dashboard (there's no public sign-up).
5. Start the dev server and open http://localhost:3000:
   ```
   npm run dev
   ```

Demo data for testing is in `supabase/seed/`.

## How I built it

I planned the app in phases (see [tasks/](tasks/)) and built it with Claude Code, reviewing each phase before moving on.
