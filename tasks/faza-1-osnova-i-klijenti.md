# Faza 1: Osnova aplikacije i klijenti (Dobar Komšija)

## Kontekst

Projekat je trenutno čist Create Next App: Next.js 16.4.6, React 19.3, Tailwind v4, a u `next.config.ts` su uključeni `cacheComponents` i `partialPrefetching`. Nema Supabase-a, prijave ni rasporeda stranica. Faza 1 postavlja temelj na kom se kasnije grade ruta, odvozi, kalendar i istorija:

1. Supabase baza: klijenti, rasporedi, odvozi, tipovi usluga i profili, sa RLS-om
2. Prijava email + lozinka (Supabase Auth) i zaštita svih ruta
3. Osnovni izgled: bočni meni, svetla/tamna/sistem tema, srpski (latinica), prilagođeno mobilnom
4. Klijenti: dodavanje, izmena, arhiviranje i vraćanje iz arhive, lista sa pretragom i filterima, stranica detalja
5. Lokacija se sama nalazi iz adrese (Nominatim), a pin može ručno da se pomeri

**Korak 0 implementacije:** ovaj plan se kopira u `tasks/faza-1-osnova-i-klijenti.md`.

---

## Odluke iz 30 pitanja

| # | Tema | Odluka |
|---|------|--------|
| 1 | Migracije | Korisnik ponovo povezuje Supabase MCP; ja primenjujem migracije. SQL fajlovi se svejedno čuvaju u `supabase/migrations/` |
| 2 | Projekat | Supabase projekat još ne postoji (pravi se u koraku 1) |
| 3 | Pristup | RLS: svaki prijavljeni korisnik čita i menja sve (deljena lista) |
| 4 | Uloge | Bez uloga; samo tabela `profiles` |
| 5 | Raspored | Jedan tip usluge za sve dane klijenta, tj. jedan red rasporeda po klijentu |
| 6 | Učestalost | Ili nedeljno (fiksni dani), ili na svakih N dana |
| 7 | Obim | Raspored se bira u formi klijenta već u fazi 1 |
| 8 | Usluge | Početna lista tipova usluga + upravljanje na stranici Podešavanja |
| 9 | Interval | Sledeći odvoz se računa **od originalnog plana** (`anchor_date + k·N`) |
| 10 | Razlog preskakanja | Fiksna lista + „Drugo“ sa slobodnim tekstom |
| 11 | Nalog | Nema javne registracije; nalog se pravi ručno u Supabase Dashboard-u |
| 12 | Reset lozinke | Nije potreban u fazi 1 |
| 13 | Hosting | Samo lokalno (`npm run dev`) |
| 14 | Meni na telefonu | Hamburger ☰ i fioka koja klizi sleva |
| 15 | Stavke menija | Sve stavke su vidljive; nedovršene su sive, sa oznakom „Uskoro“ |
| 16 | Početna `/` | Mapa Kragujevca preko celog ekrana sa pinovima aktivnih klijenata |
| 17 | Tema | Svetla / Tamna / Sistem; **podrazumevano Svetla**; poslednji izbor se pamti |
| 18 | Boja | Tirkizna |
| 19 | Tamna mapa | OSM pločice sa CSS filterom u tamnoj temi |
| 20 | Probni podaci | Poseban seed fajl sa 10–15 klijenata; pokreće se samo uz tvoju potvrdu |
| 21 | Obavezna polja | Ime i adresa |
| 22 | Kuća/Zgrada | Polja ulaz, sprat i stan postoje samo za zgradu; interfon/šifra za oba tipa |
| 23 | Tip klijenta | Domaćinstvo/Firma; firma ima naziv firme, a ime postaje „kontakt osoba“ |
| 24 | Telefon | Jedan broj, provera srpskog formata, poziv jednim dodirom (`tel:`) |
| 25 | Forma | Posebne stranice `/klijenti/novi` i `/klijenti/[id]/izmena` |
| 26 | Lista | Pretraga, tab Arhiva sa vraćanjem, filteri, stranica detalja |
| 27 | Geokodiranje | Nominatim (OSM) |
| 28 | Kada | Automatski kad korisnik napusti polje adrese (blur) |
| 29 | Adresa nije nađena | Ako tačna adresa ne postoji, uzima se **približna lokacija** (ulica ili centar naselja) unutar granica Grada Kragujevca, pa se klijent vidi na mapi sa oznakom „Približno“. Bez lokacije ostaje samo kad nije nađeno ni naselje. Pin uvek može da se postavi ili pomeri ručno |
| 30 | Područje | Cela teritorija Grada Kragujevca, sa okolnim selima |

Ove odluke donosim sam (nisu bile u pitanjima):
- Na računaru (≥1024px) bočni meni je stalno vidljiv; na telefonu je fioka.
- Mapa: Leaflet + react-leaflet.
- Validacija: zod.
- Ikone su inline SVG, bez biblioteke.
- Tipovi usluga se ne brišu nego sakrivaju (`is_active`).

---

## 1. Supabase projekat i okruženje

**Šta radiš ti:**
1. Ponovo povežeš Supabase MCP sa punim read-write pristupom.
2. Posle pravljenja projekta, u Dashboard → Authentication:
   - isključiš „Allow new users to sign up“
   - Site URL postaviš na `http://localhost:3000`
   - dodaš korisnika radnika (Add user → email + lozinka, „Auto confirm“)

**Šta radim ja preko MCP-a:**
- `create_project`:
  - ime `dobar-komsija`, organizacija **Speni** (Free plan), region `eu-central-1` (Frankfurt)
  - postojeći projekat **DentaTeam** se ne dira
  - na Free planu je ovo drugi aktivni projekat, pa je cena $0. Ako Supabase ipak navede cenu veću od nule, stajem i pitam te.
  - posle pravljenja čekam da `get_project` vrati `ACTIVE_HEALTHY`
- `get_project_url` + `get_publishable_keys` → upisujem `.env.local` i pravim `.env.example`:
  ```
  NEXT_PUBLIC_SUPABASE_URL=
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
  NOMINATIM_CONTACT=          # opciono; kontakt za Nominatim User-Agent
  ```

**npm paketi:**
- `@supabase/supabase-js`, `@supabase/ssr`
- `leaflet`, `react-leaflet`, `@types/leaflet` (dev)
- `zod`
- `server-only`

Nema UI biblioteka (pravilo iz CLAUDE.md).

---

## 2. Šema baze

Fajl: `supabase/migrations/20261202120000_initial_schema.sql`. Primenjuje se preko MCP `apply_migration`.

### Enum tipovi

| Enum | Vrednosti |
|------|-----------|
| `client_type` | `household`, `business` |
| `building_type` | `house`, `apartment_building` |
| `location_accuracy` | `exact` (kućni broj), `approximate` (ulica/naselje), `manual` (radnik postavio pin) |
| `recurrence_type` | `weekly`, `interval` |
| `pickup_status` | `pending`, `picked_up`, `skipped`, `no_garbage`, `cancelled` |
| `pickup_source` | `recurring`, `one_off` |
| `skip_reason` | `gate_locked`, `nobody_home`, `no_access`, `other` |

Kodovi u bazi su na engleskom. Srpske nazive daje UI (`lib/labels.ts`).

### Tabele

**`profiles`**: `id uuid PK → auth.users(id) on delete cascade`, `full_name text`, `phone text`, `created_at`, `updated_at`. Trigger `on_auth_user_created` automatski pravi profil. Funkcija trigera je `security definer` sa `set search_path = ''`.

**`service_types`**: `id uuid PK`, `name text unique not null`, `sort_order int`, `is_active bool default true`, `created_at`, `updated_at`. Seed u migraciji: „Redovan otpad“, „Krupni otpad“, „Šut“.

**`clients`**:

| Kolona | Tip | Napomena |
|--------|-----|----------|
| `id` | uuid PK | `gen_random_uuid()` |
| `client_type` | client_type | default `household` |
| `full_name` | text not null | Ime i prezime, ili kontakt osoba za firmu |
| `company_name` | text | check: obavezno ako je `business` |
| `address` | text not null | Ulica i broj |
| `settlement` | text not null | default `'Kragujevac'` (naselje/selo, bitno za geokodiranje) |
| `building_type` | building_type | default `house` |
| `entrance`, `floor`, `apartment_number` | text | check: moraju biti `null` za `house` |
| `entry_code` | text | Interfon/šifra ulaza |
| `phone` | text | čuva se normalizovano kao `+3816…` |
| `notes` | text | |
| `latitude`, `longitude` | double precision | check: oba null ili oba postavljena |
| `location_accuracy` | location_accuracy | check: postavljeno ako i samo ako postoje koordinate |
| `archived_at` | timestamptz | `null` = aktivan |
| `created_by` | uuid → auth.users | default `auth.uid()` |
| `created_at`, `updated_at` | timestamptz | |

Indeks: parcijalni `where archived_at is null`. PostGIS nije potreban, jer za oko 100 tačaka su dovoljne obične lat/lng kolone.

**`client_schedules`** (najviše jedan po klijentu, zbog odluke 5):

| Kolona | Tip | Napomena |
|--------|-----|----------|
| `id` | uuid PK | |
| `client_id` | uuid **unique** → clients | `on delete cascade` |
| `service_type_id` | uuid → service_types | |
| `recurrence_type` | recurrence_type | |
| `weekdays` | smallint[] | ISO: 1=Pon … 7=Ned. Check: za `weekly` neprazan niz vrednosti 1–7 |
| `interval_days` | smallint | Check: za `interval` od 2 do 60 |
| `anchor_date` | date | Check: obavezan za `interval`. Termini: `anchor_date + k·interval_days` |
| `is_active` | bool | default true (pauza rasporeda) |
| `created_at`, `updated_at` | | |

Klijent bez rasporeda nema red u ovoj tabeli. To su klijenti koji imaju samo jednokratne usluge.

**`pickups`** (u fazi 1 postoji samo tabela; generisanje i UI dolaze u fazi 2):

| Kolona | Tip | Napomena |
|--------|-----|----------|
| `id` | uuid PK | |
| `client_id` | uuid → clients | `on delete restrict`, jer se istorija čuva |
| `service_type_id` | uuid → service_types | |
| `source` | pickup_source | |
| `schedule_id` | uuid → client_schedules | `on delete set null` |
| `planned_date` | date not null | originalni datum po rasporedu; ne menja se |
| `scheduled_date` | date not null | trenutni datum; pomera se kad se odvoz prenese na sutra |
| `status` | pickup_status | default `pending` |
| `skip_reason` | skip_reason | check: obavezno kad je `status='skipped'` |
| `skip_note` | text | check: obavezno kad je `skip_reason='other'` |
| `completed_at`, `completed_by` | | |
| `notes` | text | |
| `created_at`, `updated_at` | | |

Ograničenja i indeksi:
- jedinstveni `(schedule_id, planned_date)`, da se odvoz po rasporedu ne napravi dvaput
- indeks `(scheduled_date, status)`

### Funkcije i trigeri

- `set_updated_at()`: trigger `before update` na svim tabelama.
- `save_client(p_client jsonb, p_schedule jsonb) returns uuid`, sa `security invoker`, tako da važi RLS. U jednoj transakciji radi insert ili update klijenta, upsert rasporeda ili brisanje rasporeda (kad je `p_schedule` null). Tako se klijent i raspored uvek čuvaju zajedno.

### RLS

RLS je uključen na svim tabelama. Sve politike su `to authenticated`, pa `anon` ne vidi ništa:
- `clients`: select, insert i update `using (true) with check (true)`. **Nema delete politike**: brisanje je samo arhiviranje.
- `client_schedules`: select, insert, update i delete (raspored se može ukloniti).
- `pickups`: select, insert i update. Nema delete, jer se istorija čuva.
- `service_types`: select, insert i update. Nema delete; tip se sakriva.
- `profiles`: select za sve prijavljene; update samo `id = auth.uid()`.

Posle migracije:
- MCP `get_advisors` (security + performance) da ne ostanu upozorenja
- MCP `generate_typescript_types` → `lib/supabase/database.types.ts`

### Probni podaci

Fajl `supabase/seed/demo_clients.sql` sa 12 klijenata na pravim adresama u Kragujevcu i okolnim selima. Mešavina:
- kuća i zgrada
- domaćinstvo i firma
- nedeljni raspored i raspored na N dana
- jedan klijent sa približnom lokacijom
- jedan bez lokacije

Koordinate dobijam od Nominatim-a dok pravim fajl. Pokreće se samo kad ti potvrdiš.

---

## 3. Prijava i zaštita ruta

**Supabase klijenti (`@supabase/ssr`):**
- `lib/supabase/server.ts`: `createClient()` koristi `cookies()` iz `next/headers` (`getAll`/`setAll`). `setAll` je u try/catch, jer Server Components ne mogu da postavljaju kolačiće.
- `lib/supabase/proxy.ts`: `updateSession(request)` vezuje klijenta za kolačiće zahteva i odgovora i poziva `supabase.auth.getClaims()`, što osvežava token.

**`proxy.ts` u root-u** (Next 16 naziv za Middleware; radi u Node runtime-u):
- Optimistička provera. Neprijavljen korisnik ide na `/prijava?next=<putanja>`, a prijavljen korisnik koji otvori `/prijava` ide na `/`.
- `matcher` isključuje `_next/static`, `_next/image`, `favicon.ico` i slike.

**DAL (`lib/dal.ts`, `server-only`):**
- `getCurrentUser()` je umotan u React `cache()` da bi bio jedan poziv po zahtevu.
- `requireUser()` preusmerava na `/prijava` ako nema korisnika.
- Poziva ga **svaki** upit i **svaka** Server Action. Docs upozoravaju da Proxy nije dovoljan, jer su Server Actions dostupne direktnim POST zahtevom.

**Stranica `/prijava` (`app/(auth)/prijava/`):**
- Klijentska forma sa `useActionState`.
- Server Action `login` proverava podatke zod-om, poziva `signInWithPassword` i:
  - kod greške vraća „Pogrešan email ili lozinka.“
  - kod uspeha radi `redirect(next)`. `next` mora da počinje sa `/`, a ne sa `//` (zaštita od open-redirect napada).
- Odjava: Server Action `logout()` u `app/actions/auth.ts` → `signOut()` → `redirect('/prijava')`.
- Sesija traje dok se korisnik ne odjavi (Supabase refresh token).

**Pravila za Cache Components (iz `node_modules/next/dist/docs/01-app/02-guides/authentication-with-cache-components.md`):**
- Čitanje sesije i podataka ide unutar `<Suspense>`, nikad kao `await` na vrhu layout-a.
- Statični delovi (meni, okvir stranice) idu u static shell.
- U fazi 1 nema `use cache` za podatke iz baze: svi upiti su dinamički, iza `<Suspense>` sa skeletonima. Podataka je malo, a izbegavamo zamke kod RLS-a i kolačića.
- Ako dev validacija „instant navigation“ prijavi segment gde keširanje nema smisla, taj segment dobija `export const instant = false`.

---

## 4. Izgled, tema i navigacija

**`app/layout.tsx`:**
- `<html lang="sr-Latn" suppressHydrationWarning>`
- Geist sa `subsets: ["latin", "latin-ext"]`, zbog slova č ć š ž đ
- metadata „Dobar Komšija“; `viewport` sa `themeColor` za svetlu i tamnu temu
- uklanjam `font-family: Arial` iz body-ja

**Tema:**
- `globals.css`:
  - `@custom-variant dark (&:where(.dark, .dark *));`
  - semantičke CSS promenljive za `:root` i `.dark`: background, surface, foreground, muted, border, danger
  - `@theme` sa tirkiznom paletom `--color-brand-50…950` (tirkizne nijanse, primarna oko `#14b8a6`)
  - uklanjam `prefers-color-scheme` blok
- `components/theme/ThemeScript.tsx`: inline skripta u `<head>` čita `localStorage.theme` i postavlja klasu `.dark` pre iscrtavanja, pa nema treptanja.
  - Moguće vrednosti: `light` | `dark` | `system`. **Default je `light`.**
  - Zašto ne kolačić: čitanje kolačića u root layout-u bi sa `cacheComponents` sve rute učinilo dinamičkim.
- `components/theme/ThemeToggle.tsx` (client):
  - segmentirani izbor Svetla/Tamna/Sistem
  - preferencija se čita preko `useSyncExternalStore`
  - za „Sistem“ sluša `matchMedia` promene
  - toggle je u dnu bočnog menija i na stranici Podešavanja

**Raspored stranica (`app/(app)/layout.tsx` → `components/layout/AppShell.tsx`):**
- `lib/navigation.ts` sadrži listu stavki `{ href, label, icon, ready }`:
  - Mapa
  - Klijenti
  - Danas*
  - Predstojeće usluge*
  - Kalendar*
  - Istorija*
  - Podešavanja

  Stavke sa * su sive, nisu linkovi i imaju oznaku „Uskoro“.
- `Sidebar.tsx` (server, statičan): na `lg+` je fiksna kolona od 260px. `NavLink.tsx` (client) označava aktivnu stavku preko `usePathname`.
- `MobileHeader.tsx` + `MobileNav.tsx` (client), za ekrane < `lg`:
  - traka od 56px sa ☰ i nazivom
  - fioka sleva sa providnim slojem preko ekrana
  - zatvara se na promenu rute, na ESC i na klik na sloj
- `UserMenu.tsx` (email + Odjava) čita sesiju, pa je unutar `<Suspense>`.
- Mobilni detalji:
  - dugmad najmanje 44px
  - `h-dvh`
  - `env(safe-area-inset-*)`
  - inputi 16px (iOS ne zumira)
  - `inputMode="tel"` i `autoComplete` gde ima smisla
- `app/(app)/error.tsx` i `not-found.tsx` sa porukama na srpskom.
- Uklanjam scaffold: `app/page.tsx`, a svg fajlove iz `public/` samo ako se nigde ne koriste.

---

## 5. Mapa

- `components/map/MapView.tsx` (client, Leaflet):
  - učitava se preko `next/dynamic(..., { ssr: false })` iz klijentskog wrapper-a `ClientsMap.tsx`
  - `import 'leaflet/dist/leaflet.css'`
- Pločice: `tile.openstreetmap.org`, atribucija „© OpenStreetMap saradnici“.
- Tamna tema: `.dark .leaflet-tile-pane { filter: invert(1) hue-rotate(180deg) brightness(.95) contrast(.9) }`. Pinovi nisu u tile pane-u, pa ne menjaju boju.
- Centar Kragujevca: `44.0128, 20.9114`, zoom 13. `maxBounds` = granice Grada Kragujevca (`lib/geocoding/bounds.ts`). Granice proveravam preko Nominatim-a za relaciju „Grad Kragujevac“.
- Pinovi su `L.divIcon` sa Tailwind klasama:
  - tirkizni pin za tačnu i ručnu lokaciju
  - isprekidan obrub sa „≈“ za približnu lokaciju
  - popup: ime ili naziv firme, adresa, link „Detalji“
- **Početna `/` (`app/(app)/page.tsx`):**
  - mapa preko celog ekrana sa aktivnim klijentima koji imaju koordinate
  - plutajuće dugme „+“ vodi na `/klijenti/novi`
  - kartica „N klijenata bez lokacije“ vodi na listu sa tim filterom

---

## 6. Geokodiranje (Nominatim)

`lib/geocoding/nominatim.ts` (`server-only`), funkcija `geocodeAddress(address, settlement)`:
- `GET https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=3&countrycodes=rs&viewbox=<KG bbox>&bounded=1&accept-language=sr-Latn`
- Lanac pokušaja (najviše 2 zahteva):
  1. `q="<ulica i broj>, <naselje>"`. Ako rezultat ima `house_number`, accuracy je `exact`. Ako je rezultat na nivou ulice, accuracy je `approximate`.
  2. Ako prvi pokušaj ništa ne nađe: `q="<naselje>"` daje centar naselja, sa accuracy `approximate`.
  3. Ako ni to ne nađe: `{ notFound: true }`.
- Svaki rezultat se dodatno proverava da je unutar granica Grada Kragujevca.
- Poštovanje Nominatim pravila:
  - `User-Agent: DobarKomsija/0.1` (+ `NOMINATIM_CONTACT` ako je postavljen)
  - interni red čekanja, najmanje 1s između zahteva
  - rezultat se kešira preko `'use cache'` + `cacheLife('days')` po normalizovanoj adresi. Ovo je čista funkcija ulaza, bez kolačića, pa sme da se kešira.
  - nema autocomplete-a (odluka 28 to i ne traži)
- Server Action `geocodeAction` poziva `requireUser()`, da niko spolja ne može da troši servis preko nas.
- `lib/geocoding/settlements.ts`: lista naselja za `<datalist>` (Kragujevac, Grošnica, Ždraljica, Divostin, Desimirovac, Erdeč, Korman, Mironić…). Proveravam je prema OSM-u, a slobodan unos je dozvoljen.

`components/map/LocationPicker.tsx` (client, u formi):
- Na blur polja adrese (ako se vrednost promenila i ima bar 3 znaka) ili na promenu naselja: poziv akcije, spinner „Tražim adresu…“, a zastareli odgovori se ignorišu (preko id-a zahteva).
- Statusi:
  - „Tačna lokacija“
  - „Približna lokacija, proveri pin“
  - „Adresa nije pronađena. Klikni na mapu da postaviš pin ili sačuvaj bez lokacije.“
- Pin se može prevući, a klik na mapu postavlja pin. Oba postavljaju accuracy na `manual`.
- Ako radnik ručno postavi pin pa promeni adresu, aplikacija pita „Pomeri pin na novu adresu?“ umesto da tiho prepiše njegov izbor.
- Dugme „Ukloni lokaciju“.
- Skrivena polja `latitude`, `longitude` i `location_accuracy` idu u formu.

---

## 7. Klijenti

**Validacija (`lib/clients/schema.ts`):** jedna zod šema za klijenta i server, sa porukama na srpskom.
- Obavezni su `full_name` i `address`; `company_name` je obavezan za firmu.
- Za `house` se `entrance`, `floor` i `apartment_number` brišu (postaju null).
- Telefon:
  - uklanjaju se razmaci, crtice i zagrade
  - prihvata se `06x…`, `0xx…` (fiksni, npr. 034) i `+381…`
  - normalizuje se u `+381…`, a prikazuje kao „063 123 4567“
- Raspored ima tri slučaja (`discriminatedUnion`):
  - `none`
  - `weekly` (bar jedan dan + tip usluge)
  - `interval` (N od 2 do 60, datum prvog odvoza, tip usluge)

**Upiti (`lib/clients/queries.ts`, `server-only`; svaki prvo zove `requireUser()`):**
- `getClients()`: svi klijenti (aktivni i arhivirani) sa rasporedom i nazivom tipa usluge
- `getClient(id)`
- `getMapClients()`: aktivni klijenti sa koordinatama
- `getActiveServiceTypes()`

**Akcije (`app/(app)/klijenti/actions.ts`, `'use server'`):**
- `saveClientAction(prevState, formData)` radi i dodavanje i izmenu (sa `id`): `requireUser`, zod, RPC `save_client`, `revalidatePath('/klijenti')` i `revalidatePath('/')`, pa `redirect` na detalje. Ako validacija ne prođe, vraća greške po poljima i unete vrednosti.
- `archiveClientAction(id)` postavlja `archived_at = now()`. `restoreClientAction(id)` vraća `archived_at` na null.
- `geocodeAction(address, settlement)` (videti odeljak 6).

**Stranice:**
- `/klijenti` (`page.tsx`):
  - server učitava sve klijente unutar `<Suspense>`
  - `components/clients/ClientsBrowser.tsx` (client) filtrira u memoriji, što je trenutno za 100 klijenata:
    - tabovi Aktivni/Arhiva
    - pretraga po imenu, firmi, adresi i telefonu, **bez obzira na kvačice** („petrovic“ nalazi „Petrović“; `lib/search.ts`: NFD + đ→dj)
    - filteri: tip (domaćinstvo/firma), dan odvoza (Pon–Ned ili „na N dana“), „bez lokacije“
  - početni filter može doći iz `searchParams` (npr. `?filter=bez-lokacije` sa početne)
  - kartica klijenta: ime/firma, adresa, kratak opis rasporeda, oznaka „Približno“ ili „Bez lokacije“, dugme za poziv
- `/klijenti/novi` i `/klijenti/[id]/izmena`: `components/clients/ClientForm.tsx` (client, `useActionState`) sa sekcijama:
  1. Tip klijenta: Domaćinstvo/Firma; za firmu se pojavljuje „Naziv firme“, a „Ime i prezime“ postaje „Kontakt osoba“
  2. Adresa: Ulica i broj, Naselje
  3. Objekat: Kuća/Zgrada; za zgradu se pojavljuju Ulaz, Sprat i Stan
  4. Interfon/šifra, Telefon, Napomena
  5. Lokacija: `LocationPicker`
  6. Raspored (`ScheduleFields.tsx`):
     - Bez redovnog odvoza
     - Nedeljno: čipovi Pon–Ned
     - Na svakih N dana: N + „Prvi odvoz“
     - za oba ponavljanja i Tip usluge (samo aktivni tipovi; ako klijent već ima skriven tip, on ostaje izabran)
- `/klijenti/[id]`:
  - svi podaci, dugme „Pozovi“ (`tel:`), mini mapa
  - raspored opisan rečima (`lib/schedule/describe.ts`, npr. „Svakog ponedeljka i četvrtka · Redovan otpad“ ili „Na svaka 3 dana od 5. 12. 2026. · Krupni otpad“)
  - mesto „Istorija odvoza: uskoro“
  - dugmad Izmeni, Arhiviraj (potvrda preko `<dialog>`) i Vrati iz arhive
  - `notFound()` za nepostojeći id
- `params` je u Next 16 Promise, pa se `await params` radi unutar Suspense deteta. Tipovi su `PageProps<'/klijenti/[id]'>`.

**Zajedničke UI komponente (`components/ui/`, samo Tailwind):** Button, Input, Textarea, Select, Field (label + greška), SegmentedControl, Chip, ConfirmDialog, Skeleton, icons (inline SVG).

---

## 8. Podešavanja: tipovi usluga

`/podesavanja` (`app/(app)/podesavanja/page.tsx` + `actions.ts`):
- izbor teme
- email korisnika i Odjava
- lista tipova usluga:
  - dodavanje
  - preimenovanje (inline)
  - Sakrij/Prikaži (`is_active`)
  - redosled (↑/↓ menja `sort_order`)
- Sve akcije zovu `requireUser()`.

---

## Mapa fajlova (novi i izmenjeni)

```
proxy.ts
.env.example
supabase/migrations/20261202120000_initial_schema.sql
supabase/seed/demo_clients.sql
lib/supabase/{server.ts, proxy.ts, database.types.ts}
lib/{dal.ts, navigation.ts, labels.ts, search.ts}
lib/clients/{schema.ts, queries.ts, format.ts}
lib/schedule/describe.ts
lib/geocoding/{nominatim.ts, bounds.ts, settlements.ts}
components/ui/*            components/theme/{ThemeScript, ThemeToggle}.tsx
components/layout/{AppShell, Sidebar, NavLink, MobileHeader, MobileNav, UserMenu}.tsx
components/map/{ClientsMap, MapView, LocationPicker, MiniMap, pins}.tsx
components/clients/{ClientsBrowser, ClientCard, ClientForm, ScheduleFields, ArchiveButton}.tsx
app/layout.tsx, app/globals.css                         (izmena)
app/(auth)/layout.tsx, app/(auth)/prijava/{page.tsx, LoginForm.tsx, actions.ts}
app/(app)/{layout.tsx, page.tsx, error.tsx}
app/(app)/klijenti/{page.tsx, actions.ts, novi/page.tsx, [id]/page.tsx, [id]/izmena/page.tsx, [id]/not-found.tsx}
app/(app)/podesavanja/{page.tsx, actions.ts}
app/actions/auth.ts
tasks/faza-1-osnova-i-klijenti.md                        (kopija ovog plana)
```
Briše se: `app/page.tsx` (scaffold).

## Redosled implementacije

0. Kopiram plan u `tasks/faza-1-osnova-i-klijenti.md`.
1. Supabase projekat preko MCP-a, `.env.local` i `.env.example`, npm paketi.
2. Migracija → `apply_migration` → `get_advisors` → `generate_typescript_types`.
3. Supabase klijenti, `proxy.ts`, DAL, prijava i odjava.
4. `globals.css` (tema i boje), root layout, ThemeScript i Toggle, AppShell sa menijem i fiokom.
5. Mapa i početna stranica.
6. Geokodiranje i LocationPicker.
7. Klijenti: šema, upiti, akcije, lista, detalji, forma, arhiva.
8. Podešavanja: tipovi usluga.
9. Seed probnih klijenata (uz tvoju potvrdu).
10. Provera (odeljak ispod).

## Van obima faze 1

Ovo dolazi u sledećim fazama:
- generisanje odvoza iz rasporeda i prenos na sledeći dan
- ekran Danas, ruta, GPS i Navigacija
- Predstojeće usluge i push obaveštenja
- Kalendar i Istorija
- offline rad i PWA
- reset lozinke
- deploy

Za fazu 2 ostaje: „danas“ se računa u vremenskoj zoni `Europe/Belgrade`, a termini za interval su `anchor_date + k·N` (odluka 9).

---

## Provera

**Automatski:**
- `npm run lint`
- `npm run build`: build proverava i pravila Cache Components, npr. `cookies()` van `<Suspense>`.

**Supabase (MCP):**
- `list_tables`: sve tabele postoje i imaju RLS
- `get_advisors` (security i performance): bez upozorenja
- `execute_sql` sa negativnim testovima ograničenja: firma bez naziva, kuća sa spratom, `weekly` bez dana, samo jedna koordinata. Svi moraju da padnu.
- REST zahtev sa publishable ključem, bez sesije: `clients` vraća prazan rezultat.

**Ručno (`npm run dev`, na računaru i u mobilnoj emulaciji 375px):**
1. Neprijavljen korisnik koji otvori `/klijenti` završava na `/prijava?next=/klijenti`. Pogrešna lozinka daje poruku na srpskom; ispravna vodi na `/klijenti`. Posle odjave dugme Nazad ne prikazuje podatke.
2. Tema:
   - u novom browseru (prazan localStorage) uključena je Svetla
   - posle izbora Tamne i reload-a ostaje Tamna, bez treptanja
   - Sistem prati operativni sistem
   - mapa je tamna u tamnoj temi
3. Na 375px fioka se otvara i zatvara, zatvara se posle navigacije, a stavke „Uskoro“ nisu klikabilne. Na ≥1024px meni je stalno vidljiv.
4. Novi klijent:
   - polja za kuću i zgradu se menjaju po izboru
   - „Kralja Petra I 12“, Kragujevac → tačan pin
   - nepostojeći broj u Grošnici → pin „Približno“ (ulica ili centar sela), klijent se vidi na mapi
   - prevučen pin → `manual`
   - besmisleno naselje → „nije pronađena“; klijent se čuva bez lokacije, pojavljuje se u filteru „Bez lokacije“, a nema ga na mapi
5. Raspored: nedeljni (Pon, Čet) i „na 3 dana od datuma“ se čuvaju, a detalji ih prikazuju rečima.
6. Firma bez naziva firme daje grešku; firma sa nazivom se u listi prikazuje po nazivu.
7. Izmena radi. Arhiviranje (sa potvrdom) uklanja klijenta sa mape i iz aktivnih, a dodaje ga u Arhivu. Vraćanje radi. Red u bazi postoji sve vreme.
8. Pretraga „petrovic“ nalazi „Petrović“; filteri po tipu i danu rade.
9. Tip usluge „Baštenski otpad“: dodavanje radi; posle sakrivanja nije ponuđen u novoj formi, ali ostaje kod postojećih klijenata.
10. Posle seed-a ima 12 pinova na početnoj mapi, a približni pinovi su vizuelno drugačiji.
