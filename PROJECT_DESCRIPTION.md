# Dobar Komšija — Project Description

## Overview
A web app for a worker who collects garbage from clients' doors in Kragujevac.
The map is the main screen, similar to the Wolt partner app. The worker manages
clients, sees which pickups are done and which are left, and follows an
optimized route.

## Users & platform
- One worker account for now, with email + password login (Supabase Auth).
- Later, several workers will share the same client list.
- UI language: Serbian (Latin script).
- Web first and mobile-friendly. Later it will be installable as a PWA.
- Light and dark theme, with a toggle.
- Works offline for the basics: today's tasks and marking pickups. Changes
  sync when the connection is back.

## Clients
- Households and businesses, about 30–100 active.
- Fields: full name, address, house or apartment building, floor, apartment
  number and entrance, intercom/entry code, phone, optional notes.
- Location: found automatically from the address. The pin can be moved by hand.
- Add, edit, delete. Deleting archives the client: it disappears from the map
  and the lists, but its history is kept.

## Map & route
- OpenStreetMap-based map of Kragujevac (other cities later).
- The worker's live GPS position is shown on the map.
- Markers show today's pickup status.
- The app orders the stops automatically for driving, starting from the
  worker's current location. The worker can reorder them by hand.
- A "Navigate" button opens the next address in Google Maps or Waze.
- After a pickup is marked as done, the app shows the next stop.

## Pickups
- Schedule: recurring (fixed weekdays per client) plus one-off appointments.
  Each pickup has a date only, with no time.
- Statuses: pending, picked up, skipped (with a reason), no garbage,
  cancelled by client.
- Pending pickups that are not done by the end of the day move to the next day.

## Interface
- Full-screen map.
- Side menu with: Clients, Today (done / remaining), Upcoming services,
  Calendar, History.
- Bottom panel with the current stop: client, address, Navigate, Mark as
  picked up.

## Upcoming services
- One-off services can be scheduled in advance, with several named service
  types (e.g. regular waste, bulky waste, rubble).
- A push notification arrives 24 hours before each upcoming service.

## Calendar
- Monthly view. Each day shows how many clients are scheduled. Clicking a day
  opens its client list.

## History
- Total number of pickups per client.
- Statistics per day, week and month.

## Not in the first version
- Payments and billing.
- Messages to clients (SMS/Viber), maybe later.
- Multiple workers and other cities.

## Tech stack
Next.js 16 (App Router), React 19, TypeScript, Supabase (Postgres, Auth),
Tailwind CSS v4, npm.
