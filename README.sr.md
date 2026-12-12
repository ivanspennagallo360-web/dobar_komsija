# Dobar Komšija

Aplikacija za radnika koji odvozi otpad od vrata klijenata u Kragujevcu: mapa sa klijentima,
današnja ruta sa redosledom i navigacijom, predstojeće usluge, kalendar, istorija i podsetnici.
English version: [README.md](README.md). Opis je u [PROJECT_DESCRIPTION.md](PROJECT_DESCRIPTION.md), a planovi faza u [tasks/](tasks/).

## Tehnologije

- Next.js 16 (App Router, Cache Components), React 19, TypeScript
- Supabase: Postgres sa RLS-om, Auth (email + lozinka), pg_cron, pg_net, Vault
- Tailwind CSS v4, bez UI biblioteke
- Leaflet sa OpenStreetMap pločicama; adrese se pretvaraju u lokaciju preko Nominatim-a,
  a ruta se računa preko OSRM-a
- PWA: ručno pisan service worker (`public/sw.js`), Web Push (`web-push`)

## Pokretanje

1. `npm install`
2. Kopiraj `.env.example` u `.env.local` i popuni (opis svake promenljive je u fajlu):
   - `NEXT_PUBLIC_SUPABASE_URL` i `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
     (Supabase Dashboard → Project Settings → API Keys)
   - ostale su za obaveštenja i trebaju tek na serveru
3. `npm run dev` i otvori <http://localhost:3000>

Javne registracije nema: nalog se pravi u Supabase Dashboard-u
(Authentication → Users → Add user, sa „Auto confirm“).

Na telefonu u istoj Wi-Fi mreži: `npm run dev:telefon` i `https://<adresa računara>:3000`
(sertifikat iz `certificates/`, telefon jednom prikaže upozorenje).

## Komande

| Komanda | Šta radi |
|---------|----------|
| `npm run dev` | dev server |
| `npm run dev:telefon` | dev server sa HTTPS-om (GPS na telefonu) |
| `npm run build` | produkcijski build; proverava i pravila Cache Components |
| `npm run start` | pokreće build lokalno (tu radi i service worker) |
| `npm run lint` | ESLint |

## Bez interneta

- Service worker se uključuje samo u produkciji. Čuva Mapu i Danas, statične fajlove i
  pločice mape koje su već viđene.
- Promene statusa i ručni redosled idu u red na uređaju (`localStorage`) i šalju se na
  `/api/sinhronizacija` čim se veza vrati. Traka iznad sadržaja pokazuje koliko čeka.
- Ostale izmene (klijenti, zakazivanje) traže internet.

## Deploy (Vercel)

Aplikacija je na Vercel-u (Hobby), projekat `dobar-komsija`, adresa
<https://dobar-komsija-ten.vercel.app>, region `fra1` (pored Supabase-a u Frankfurtu).
`.vercelignore` ne šalje `.env*.local`, `/certificates/`, `/tasks/` ni `/supabase/` (samo koren; `lib/supabase/` ide).

**Nova verzija:** `npx vercel deploy --prod` iz ovog foldera.

**Promenljive** (Vercel → Project → Settings → Environment Variables, okruženje Production):

| Promenljiva | Odakle |
|-------------|--------|
| `NEXT_PUBLIC_SUPABASE_URL` | `.env.local` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `.env.local` |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | `.env.local` |
| `VAPID_PRIVATE_KEY` | `.env.local` (tajno) |
| `VAPID_SUBJECT` | adresa aplikacije, npr. `https://dobar-komsija.vercel.app` |
| `CRON_SECRET` | `.env.local` (tajno) |
| `SUPABASE_SECRET_KEY` | Supabase → Project Settings → API Keys → Secret keys (tajno) |
| `NOMINATIM_CONTACT`, `OSRM_URL` | opciono |

Posle izmene promenljive treba nova verzija (`npx vercel deploy --prod`), jer se
`NEXT_PUBLIC_*` upisuju u kod pri buildu.

**Supabase posle prvog deploy-a:**
- Authentication → URL Configuration: Site URL je adresa sa Vercel-a.
- Migracija `20261206120000_push_cron_config.sql`, pa Vault tajne `dk_app_url` (adresa) i
  `dk_cron_secret` (isto kao `CRON_SECRET`) preko `set_push_cron_config`, iz skripte koja
  čita `.env.local` i koristi `SUPABASE_SECRET_KEY` (lozinka se nigde ne ispisuje).
- Migracija `20261206120100_push_cron.sql`: cron `dk-push-reminders` svakih 15 minuta
  od 18 do 24 h po Beogradu zove `/api/push/podsetnici`.
- Provera: `select * from cron.job_run_details order by start_time desc limit 5;`

## Baza

- Migracije su u `supabase/migrations/` i primenjuju se redom.
- Svaka nova tabela traži eksplicitan `GRANT` za ulogu `authenticated`, tačno prema RLS
  politikama; `anon` ne dobija ništa.
- `pickups` i `route_days` menjaju se samo preko funkcija (`security definer`); direktan
  INSERT/UPDATE iz aplikacije nije dozvoljen.
- `supabase/seed/demo_podaci.sql` dodaje probne klijente („Demo …“), a
  `supabase/seed/demo_brisanje.sql` ih briše. Pokreću se ručno, samo kad treba.
