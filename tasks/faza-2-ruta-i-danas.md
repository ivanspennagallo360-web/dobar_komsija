# Faza 2: Ruta, GPS i ekran Danas (Dobar Komšija)

## Kontekst

Faza 1 je gotova: prijava, tema, meni, klijenti sa rasporedom i mapa sa pinovima. Tabela `pickups` postoji, ali je prazna i ništa je ne puni. Faza 2 od početne mape pravi radni ekran za ceo dan:

1. Današnji odvozi nastaju iz stalnog rasporeda i jednokratnih termina. Nedovršeni prelaze na sledeći dan.
2. Markeri po statusu i svi statusi odvoza, uključujući preskočeno sa razlogom
3. Radnikova GPS pozicija uživo
4. Ruta se sama optimizuje od trenutne lokacije, a redosled može da se menja ručno
5. Donji panel sa trenutnom stanicom, dugmetom „Navigacija“ (Google Maps/Waze) i prelaskom na sledeću stanicu
6. Ekran „Danas“ (urađeno / preostalo)

**Posle odobrenja:** plan se samo čuva u `tasks/faza-2-ruta-i-danas.md`. Implementacija počinje tek kad je posebno zatražiš.

**Stanje baze** (provereno preko MCP-a, 2026-12-02):
- Postgres 17
- primenjene su samo migracije `initial_schema` i `api_grants`; `review_fixes` nije
- `pg_cron` je dostupan, ali nije uključen
- 1 klijent, bez rasporeda i bez odvoza

---

## Odluke

### Tvoji odgovori

| # | Tema | Odluka |
|---|------|--------|
| 1 | Korak 0 | Samo migracija `review_fixes`. Bez seed-a i bez brisanja ostataka (`BaseTiles.tsx`, `page.html`, `react-leaflet`) |
| 2 | Generisanje | Postgres funkcija pravi dan. Poziva je `pg_cron`, a aplikacija pri otvaranju, za slučaj da cron zakasni |
| 3 | Duplikat | Prenet i današnji odvoz istog klijenta se spajaju u jedan, sa oznakom „kasni N dana“. U istoriji se broji kao jedan odvoz |
| 4 | Jednokratni | Dugme „Zakaži odvoz“ na stranici klijenta. Ekran Predstojeće usluge i push ostaju za kasnije |
| 5 | Optimizacija | OSRM javni server. Ako ne radi, redosled se računa po vazdušnoj liniji |
| 6 | Kraj rute | Kod poslednjeg klijenta (otvorena ruta) |
| 7 | Kada | Automatski jednom, kad se dan prvi put otvori, uz dugme „Optimizuj ponovo“. Ručne promene se nikad ne gaze automatski |
| 8 | Linija | Cela ruta kroz preostale stanice; markeri imaju redni broj |
| 9 | Mapa | Samo današnje stanice. Prekidač „Svi klijenti“ dodaje ostale kao sive pinove |
| 10 | Praćenje | Mapa prati radnika. Ručno pomeranje gasi praćenje, a dugme „Moja lokacija“ ga vraća |
| 11 | Bez GPS-a | Poslednja poznata pozicija sa uređaja, a ako je nema, centar Kragujevca. Na mapi stoji obaveštenje |
| 12 | Navigacija | Jedno dugme. Aplikacija se bira u Podešavanjima (podrazumevano Google Maps) |
| 13 | Status | „Odvezeno“ jednim dodirom, bez potvrde, uz „Poništi“ 5 s. Ostali statusi su u meniju „Drugo…“ |
| 14 | Redosled | Prevlačenje u listi Danas (dnd-kit) i dugme „Idi ovde sledeće“ |
| 15 | Ispravka | Status može da se promeni samo istog dana |
| 16 | Prenos | Na sledeći dan prelazi samo „Na čekanju“ |
| 17 | GPS test | Na računaru, sa emulacijom lokacije u Chrome DevTools → Sensors |
| 18 | Test podaci | Klijente dodaješ ručno kroz aplikaciju |
| 19 | Arhiva | Arhiviranje otkazuje odvoze na čekanju. Vraćanje iz arhive ih ne vraća |

### Odluke koje donosim sam (po preporuci)

- **Spajanje važi samo za istog klijenta i isti tip usluge.** Krupni otpad i redovan odvoz ostaju odvojeni, ali u ruti stoje jedan do drugog jer su na istoj adresi. Od spojenih ostaje najstariji odvoz, a napomene se prepisuju na njega.
- **Novi status `merged` („Spojeno“).** Ne bira se ručno, ne prikazuje se i ne broji se u istoriji.
- **Dopuna propuštenih dana.** Ako nekoliko dana nije radio ni cron ni aplikacija, funkcija dopunjuje propuštene dane (najviše 14 unazad) i odmah ih spaja. Tako „nedovršeno prelazi na sutra“ važi uvek.
- **Klijent dodat ili izmenjen tokom dana** dobija današnji odvoz odmah, a ne tek sa sledećim cron-om. Izmena rasporeda ne otkazuje odvoze koji već postoje.
- **Stanice bez lokacije** su u istoj listi „Preostalo“, sa oznakom „Bez lokacije“. Optimizacija ih stavlja na kraj. Nema ih na mapi ni na liniji rute, a Navigacija traži njihovu adresu tekstom.
- **Linija rute ide preko Route Handler-a** (`POST /api/ruta`), a ne preko Server Action. Server Actions se izvršavaju jedna po jedna (`02-guides/server-actions.md`), pa bi spor OSRM zadržao „Odvezeno“.
- **Izabrana stanica se pamti u maloj klijentskoj prodavnici stanja, ne u URL-u.** `?stop=` bi na svaku promenu ponovo učitavao ceo dan sa servera, a pod `<Activity>` zastareva.
- **Zaštita od dvostrukog dodira na „Odvezeno“.** Panel odmah prelazi na sledeću stanicu, pa se dodiri oko 700 ms posle označavanja ignorišu.
- **GPS pozicija daleko van Kragujevca se ignoriše** za rutu i praćenje, uz poruku „Lokacija je van Kragujevca“. Gotove lokacije u DevTools-u su npr. Berlin.
- **dnd-kit klasični paketi** `@dnd-kit/core`, `@dnd-kit/sortable` i `@dnd-kit/utilities`, jer je `@dnd-kit/react` još 0.x. To je biblioteka samo za ponašanje; izgled je i dalje samo Tailwind.
- **Izbor aplikacije za navigaciju se čuva u localStorage**, po uređaju, kao tema.
- **Na računaru (≥1024px) panel je plutajuća kartica dole levo.** Na telefonu je to donji panel koji se skuplja i širi.

---

## 1. Korak 0: migracija review_fixes

- `apply_migration` (ime `review_fixes`) sa fajlom `supabase/migrations/20261202130000_review_fixes.sql`, bez izmena
- `get_advisors` (security i performance) i `generate_typescript_types` → `lib/supabase/database.types.ts`
- `moveServiceTypeAction` u `app/(app)/podesavanja/actions.ts` prelazi na `rpc('move_service_type', { p_id, p_direction })`. Zod provere ostaju, a dodaje se poruka za greške `P0002` i `22023`.

## 2. Baza

Pravila iz faze 1 važe i ovde:
- funkcije su `security invoker` i imaju `set search_path = ''`
- posle svake funkcije ide `revoke execute … from public, anon` i `grant execute … to authenticated`
- svaka nova tabela dobija eksplicitne GRANT-ove (vidi `api_grants.sql`), inače se dobija „permission denied“

### Migracija A: `20261202140000_pickup_status_merged.sql`

```sql
alter type public.pickup_status add value if not exists 'merged';
```

Ide u posebnu migraciju. `apply_migration` izvršava ceo fajl u jednoj transakciji, a Postgres ne dozvoljava da se nova enum vrednost koristi u istoj transakciji u kojoj je dodata.

### Migracija B: `20261202140100_pickups_and_route.sql`

**`pickups`, nove kolone:**
- `merged_into_id uuid references pickups(id) on delete restrict`
  - check: `(status = 'merged') = (merged_into_id is not null)`
  - check: `merged_into_id <> id`
  - indeks na koloni
- `route_position smallint check (route_position > 0)`: mesto među današnjim odvozima na čekanju; null ide na kraj

**Nova tabela `route_days`** (jedan red po danu):

| Kolona | Opis |
|--------|------|
| `day date` PK | dan |
| `prepared_at` | kada je `prepare_today` poslednji put prošao |
| `ordered_at` | poslednja promena redosleda, ručna ili optimizacijom |
| `optimized_at` | poslednja optimizacija |
| `start_latitude`, `start_longitude` | početna tačka; check za par i opseg |
| `start_source` | `gps` / `last_known` / `default` |
| `routing_source` | `osrm` / `straight_line` |
| `created_at`, `updated_at` | `updated_at` puni trigger `set_updated_at` |

RLS i prava:
- RLS select, insert i update za `authenticated`
- `grant select, insert, update` za `authenticated`
- pun pristup za `service_role`

**Funkcije:**
- `belgrade_today()`: `(now() at time zone 'Europe/Belgrade')::date`. Ispravno je i pri prelasku na letnje i zimsko vreme, a sat na telefonu ne utiče.
- `prepare_today()` vraća jsonb sa brojevima. Bezbedna je za ponovno pokretanje. Redom:
  1. `pg_advisory_xact_lock`, da se cron i aplikacija ne preklope
  2. Određuje početni dan: dan posle poslednjeg pripremljenog, ali najranije danas − 13. Prvi put je to danas.
  3. **Generisanje** za svaki dan od početnog do danas. Uzima aktivne rasporede klijenata koji nisu arhivirani, za dane od kad raspored postoji:
     - nedeljni: `isodow = any(weekdays)`
     - na N dana: `dan >= anchor_date and (dan - anchor_date) % N = 0`. Uslov `dan >= anchor` je potreban jer u Postgres-u `-3 % 3 = 0`.

     Pravi odvoz sa `planned_date = dan` i `scheduled_date = danas`, uz `on conflict (schedule_id, planned_date) do nothing`.
  4. **Prenos**: odvozi `pending` sa `scheduled_date < danas` (klijent nije arhiviran) dobijaju `scheduled_date = danas` i `route_position = null`.
  5. **Spajanje**: među današnjim `pending` odvozima, po paru (klijent, tip usluge) ostaje jedan. Prednost ima najstariji `planned_date`, zatim `one_off` ispred `recurring`, zatim `created_at`, pa `id`. Ostali dobijaju `merged` i `merged_into_id`, a njihove napomene se dopisuju na odvoz koji ostaje.
  6. Upisuje `route_days.prepared_at`.
- `set_route_order(p_ids uuid[])`:
  - zaključava današnje odvoze na čekanju
  - numeriše ih 1..n: prvo redom iz `p_ids` (duplikati i nepoznati id-jevi se ignorišu), pa ostali po dosadašnjem redu
  - upisuje `route_days.ordered_at`
- `save_optimized_route(p_ids, p_start_lat, p_start_lng, p_start_source, p_routing_source, p_auto)` vraća `boolean`:
  - zaključava red u `route_days`
  - ako je `p_auto` i `ordered_at` već postoji, vraća `false`. Tako automatska optimizacija nikad ne pregazi ručni redosled, čak ni kad prevlačenje stigne dok se ona još računa.
  - inače poziva `set_route_order` i upisuje početnu tačku i `routing_source`
- `set_pickup_status(p_id, p_status, p_skip_reason, p_skip_note)`:
  - radi samo ako je `scheduled_date = belgrade_today()`
  - vraća na `pending` (briše `completed_*` i `skip_*`) ili postavlja završen status, uz `completed_at` i `completed_by = auth.uid()`
  - `route_position` se ne dira, pa se „Vrati na čekanje“ vraća na staro mesto
  - greške:

    | Kod | Kada |
    |-----|------|
    | `DK010` | odvoz nije današnji |
    | `DK011` | traži se status `merged` |
    | `DK012` | odvoz je spojen |
    | `DK013` | vraćanje na čekanje za arhiviranog klijenta |
    | `DK014` | preskočeno bez razloga, ili „Drugo“ bez napomene |
    | `P0002` | odvoz ne postoji |
- `schedule_one_off(p_client_id, p_date, p_service_type_id, p_notes)` vraća `uuid`. Pravi odvoz sa `source = 'one_off'` i `planned = scheduled = p_date`. Greške:

  | Kod | Kada |
  |-----|------|
  | `DK020` | datum je van opsega od danas do godinu dana unapred |
  | `DK021` | klijent je arhiviran ili ne postoji |
  | `DK001` | tip usluge je sakriven |
  | `DK022` | već postoji isti odvoz na čekanju (isti klijent, tip i datum) |
- `cancel_one_off(p_id)`: samo za `one_off` na čekanju, od danas pa nadalje; postavlja `cancelled`.
- `archive_client(p_id)`: u jednoj transakciji arhivira klijenta i otkazuje sve njegove odvoze na čekanju (`cancelled`, `completed_*`, `route_position = null`). Vraćanje iz arhive ostaje postojeći update.

### Migracija C: `20261202140200_cron.sql`

```sql
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;
select cron.schedule('dk-prepare-today', '5 * * * *', $$select public.prepare_today()$$);
```

- Posao se pokreće svakog sata u :05 po UTC-u. Tako pokriva 00:05 po beogradskom vremenu i leti i zimi, a ako jedan prolaz ne uspe, sledeći to ispravlja.
- Radi kao `postgres` (vlasnik tabela, zaobilazi RLS). `auth.uid()` je tada null, a funkcija ga ne koristi.

Posle migracija:
- `get_advisors`
- `generate_typescript_types`
- `merged: 'Spojeno'` u `PICKUP_STATUS_LABELS` (`lib/labels.ts`). TypeScript će to sam tražiti.

## 3. Serverski sloj

**Učitavanje** (`lib/pickups/queries.ts`, `server-only`, po uzoru na `lib/clients/queries.ts`):
- `getTodayRoute()` vraća današnje odvoze koji nisu spojeni, uz polja klijenta za panel (ime/firma, adresa, naselje, ulaz/sprat/stan, interfon, telefon, napomena, koordinate, preciznost), tip usluge i red iz `route_days`.
- `getClientUpcomingOneOffs(clientId)`
- **Učitavanje nikad ne poziva `prepare_today`.** Dokumentacija kaže da izmene ne smeju biti sporedni efekat renderovanja (`02-guides/data-security.md`, „Avoiding side-effects during rendering“). Dan priprema klijentski hook (odeljak 4).

**Server Actions** (`app/actions/pickups.ts`, `'use server'`):
- `prepareTodayAction`
- `setPickupStatusAction`
- `setRouteOrderAction`
- `scheduleOneOffAction` (radi sa `useActionState`)
- `cancelOneOffAction`

Svaka akcija:
- poziva `requireUser()`
- proverava ulaz zod-om (`lib/pickups/schema.ts`)
- poziva RPC
- poziva `revalidateToday()`, što je `revalidatePath('/')` i `revalidatePath('/danas')`
- vraća `ActionResult`

Greške `DK0xx` pretvara u srpske poruke `lib/pickups/errors.ts`.

**Optimizacija** (`app/actions/optimize.ts`, `optimizeRouteAction({ start, mode: 'auto' | 'manual' })`; ne `route.ts`, jer Next svaki `route.ts` u `app/` tretira kao Route Handler):
1. Učitava današnje odvoze na čekanju iz baze; spiskovima koje šalje klijent ne veruje.
2. Za 2–99 stanica sa lokacijom traži OSRM matricu vremena. Ako OSRM ne odgovori, računa vazdušnu liniju.
3. Rešava redosled, a stanice bez lokacije stavlja na kraj.
4. Poziva `save_optimized_route` i vraća `{ ok, applied, routing }`.

**Linija rute** (`app/api/ruta/route.ts`, `POST`):
- bez prijave vraća 401 JSON
- zod: 2–100 tačaka, sve unutar Kragujevca (uz rezervu)
- vraća geometriju puta; kad OSRM ne radi, vraća `{ ok: false }`, pa klijent crta isprekidane prave linije

**OSRM** (`lib/route/osrm.ts`, `server-only`, po uzoru na `lib/geocoding/nominatim.ts`):
- Server je `OSRM_URL` iz env-a, podrazumevano `https://router.project-osrm.org`.
- Pravila javnog servera: najviše 1 zahtev u sekundi (red čekanja 1,1 s), `User-Agent: DobarKomsija/0.1`, atribucija OSRM na mapi.
- `durationMatrix(points)`: `/table/v1/driving/{lng,lat;…}?annotations=duration&fallback_speed=8.33&fallback_coordinate=snapped`
- `routeGeometry(points)`: `/route/v1/driving/…?overview=full&geometries=geojson&steps=false`
- Obe funkcije koriste `'use cache'` sa `cacheLife('days')`. To je dozvoljeno jer su čiste funkcije ulaza, bez kolačića (`01-directives/use-cache.md`). Koordinate se zaokružuju na 5 decimala.
- Timeout je 6 s. Na grešku funkcija baca izuzetak, pa se greška ne kešira.
- Ne koristi se OSRM `trip`, jer otvorenu rutu sa slobodnim krajem ne podržava (`roundtrip=false` radi samo sa fiksnim krajem).

**Čiste funkcije, bez zavisnosti:**
- `lib/route/optimize.ts`: `solveOpenPath(matrix)`. Početak je fiksan, a kraj slobodan. Prvo „najbliži sused“, zatim or-opt i 2-opt dok ima poboljšanja. Matrica je nesimetrična (jednosmerne ulice). Rezultat je uvek isti za isti ulaz.
- `lib/route/geo.ts`: haversine i rezervna matrica (udaljenost × 1,3 pri 30 km/h).
- `lib/route/navigation-links.ts`:

  | Aplikacija | Sa koordinatama | Bez koordinata |
  |------------|-----------------|----------------|
  | Google Maps | `https://www.google.com/maps/dir/?api=1&destination=lat,lng&travelmode=driving` | `destination=` adresa tekstom |
  | Waze | `https://waze.com/ul?ll=lat,lng&navigate=yes` | `?q=` adresa tekstom |
- `lib/dates.ts`: dodaje se `addDaysIso`, `daysBetweenIso` i `formatTimeSr`.
- `lib/labels.ts`: dodaje se `lateLabel(n)`, npr. „kasni 1 dan / 2 dana / 5 dana“ (preko `pluralSr`), i boje statusa.

**Izmene u `app/(app)/klijenti/actions.ts`:**
- Arhiviranje ide preko `rpc('archive_client')`.
- Posle uspešnog čuvanja i vraćanja iz arhive poziva se `rpc('prepare_today')`. Ako taj poziv ne uspe, čuvanje se ne prekida.
- `revalidateClients()` osvežava i `/danas`.

**Tok podataka na klijentu** (`02-guides/interactive-apps.md`):
- Podaci sa servera su izvor istine. Ekran drži `useOptimistic(route.stops, reducer)` (`lib/pickups/optimistic.ts`).
- Promena ide kroz `startTransition`: prvo optimistička izmena, zatim akcija. `revalidatePath` u istom odgovoru vraća sveže podatke, a optimistički sloj se poravnava sa njima.
- Ako akcija vrati grešku, prikaz se sam vraća na staro i pojavljuje se poruka.

## 4. Mapa rute (početna `/`)

- **`app/(app)/page.tsx`:** statični okvir ostaje. Unutar `<Suspense>` se paralelno učitavaju `getTodayRoute()` i ostali aktivni klijenti, pa se prikazuje `RouteScreen`. Dugme „+“ prelazi u stub kontrola.
- **Klijentska stanja** preko `useSyncExternalStore`, po uzoru na `lib/theme.ts`:
  - `lib/geolocation/store.ts`: `watchPosition` počinje kad se prijavi prvi slušalac, a `clearWatch` se zove kad se odjavi poslednji. Bezbedno je za `<Activity>` (samo jedan GPS watch). Stanja: `idle | ok | denied | unavailable | unsupported | outside`.
  - `lib/geolocation/last-position.ts`: poslednja pozicija u localStorage (najviše na 30 s ili 100 m)
  - `lib/route/selection.ts`: izabrana stanica
  - `lib/preferences/nav-app.ts`: `google` ili `waze`
- **`components/route/RouteScreen.tsx`** (client): optimistički odvozi, praćenje, „Poništi“, prekidač „Svi klijenti“ i meni statusa. Kad `<Activity>` sakrije stranicu, cleanup u `useLayoutEffect` gasi poruku i meni (`02-guides/preserving-ui-state.md`).
- **`RouteMapLazy.tsx` i `RouteMap.tsx`:** Leaflet preko `next/dynamic` sa `ssr: false`. Mapa se pravi i uništava u istom efektu (`createMap` iz `components/map/leaflet.ts`, obrazac iz `PickerMap.tsx` sa `useEffectEvent`). Posebni efekti za:
  - markere stanica
  - sive pinove ostalih klijenata
  - liniju rute (puna linija, ili isprekidana kad je približna)
  - tačku radnika sa krugom preciznosti
  - praćenje (`panTo`, pomereno za visinu panela)
  - „Moja lokacija“ (`flyTo`, zoom 16)
- **`routePins.ts`**: `L.divIcon` sa kešom, kao `pins.tsx`:

  | Stanje | Marker |
  |--------|--------|
  | na čekanju | tirkizni krug sa rednim brojem |
  | trenutna stanica | veći krug sa prstenom, iznad ostalih |
  | odvezeno | zeleni ✓ |
  | preskočeno | žuti „!“ |
  | nema otpada | sivi „–“ |
  | otkazao klijent | crveni × |
  | kasni | crveni ugao |
  | ostali klijenti | sive tačke |
- **`MapControls.tsx`:** Moja lokacija, Svi klijenti, Optimizuj ponovo, „+“.
- **`useRouteGeometry.ts`:** liniju računa iznova samo kad se promeni redosled preostalih stanica, ili kad je radnik više od 300 m od početka linije i prošlo je bar 60 s. Nikad na svaki GPS signal; uz debounce i prekid zastarelih zahteva.
- **`useAutoOptimize.ts`** (deli ga i Danas):
  - radi samo kad `route_days.ordered_at` ne postoji i ima bar 2 stanice sa lokacijom
  - čeka prvi GPS signal najviše 8 s, pa uzima poslednju poznatu poziciju, pa centar Kragujevca
  - jedan zahtev po danu; baza je druga zaštita
- **`useEnsureToday.ts`:** poziva `prepareTodayAction` kad dan nije pripremljen. Takođe proverava pri povratku u tab i na svakih 60 s da li je u međuvremenu počeo novi dan.
- **Obaveštenja na mapi:**
  - „Ruta nije računata od tvoje stvarne lokacije“
  - „Redosled je približan (vazdušna linija)“
  - GPS odbijen / nedostupan / van Kragujevca

## 5. Donji panel i statusi

- **`StopPanel.tsx`:** na telefonu donji panel koji se skuplja i širi; na računaru plutajuća kartica.
  - Sadržaj:
    - „Stanica n od M“
    - ime ili firma i adresa sa ulazom, spratom i stanom (`formatUnit`)
    - interfon/šifra
    - „Pozovi“ (`tel:`)
    - napomena klijenta i napomena odvoza
    - tip usluge i oznaka „kasni N dana“
  - Dugmad: **Navigacija** · **Odvezeno** · **Drugo…**
  - Za izabranu stanicu koja nije trenutna: „Idi ovde sledeće“ i „Nazad na trenutnu“.
  - Kad je sve urađeno: „Svi odvozi za danas su završeni.“
- **`StatusSheet.tsx`** (`<dialog>`, kao `ConfirmDialog`):
  - Preskočeno, sa razlozima (zaključana kapija, nema nikoga, nema pristupa, Drugo sa obaveznom napomenom)
  - Nema otpada
  - Otkazao klijent
  - Na ekranu Danas još i Odvezeno i „Vrati na čekanje“
- **`UndoToast.tsx`:** „Poništi“ 5 s; vraća status na `pending`.
- **`NavigateButton.tsx`:** link (`target="_blank" rel="noopener"`) ka aplikaciji izabranoj u Podešavanjima.

## 6. Ekran Danas (`/danas`)

- `npm install @dnd-kit/core @dnd-kit/sortable @dnd-kit/utilities`
- `app/(app)/danas/page.tsx`: statičan naslov. Datum i dan u nedelji su u Suspense detetu.
- `components/route/DanasScreen.tsx`:
  - napredak „Urađeno N od M“ sa trakom
  - „Optimizuj ponovo“: jednom traži GPS, pa uzima poslednju poznatu poziciju, pa centar
  - **Preostalo**:
    - redni broj, ime, adresa, tip usluge, oznake „kasni“ i „Bez lokacije“
    - dodir na stavku → `selectStop(id)` i prelazak na mapu
    - „…“ otvara meni statusa
  - **Urađeno**:
    - status, vreme i razlog
    - dodir otvara meni statusa (promena ili „Vrati na čekanje“)
- `SortableStopList.tsx`:
  - `DndContext` sa `id={useId()}`
  - `PointerSensor` sa pomakom od 4 px i `KeyboardSensor`
  - prevlači se samo za ručicu (`touch-none`), pa ostatak liste normalno skroluje
  - pomeranje samo po vertikali
  - srpske poruke za čitače ekrana
  - kraj prevlačenja → `arrayMove`, optimistička izmena, `setRouteOrderAction`
- `lib/navigation.ts`: `/danas` dobija `ready: true`. U `icons.tsx` se dodaju ikone: navigacija, lokacija, ručica, poništi, ruta, više.

## 7. Jednokratni odvozi na stranici klijenta

- `app/(app)/klijenti/[id]/page.tsx`: nova kartica „Zakazani odvozi“ u sopstvenom `<Suspense>`. Prikazuje datum, tip i napomenu, uz „Otkaži“ (sa potvrdom).
- Dugme „Zakaži odvoz“ otvara `components/pickups/ScheduleOneOffDialog.tsx` (`<dialog>` sa `useActionState`):
  - datum od danas do godinu dana unapred
  - aktivni tipovi usluga
  - napomena
- Za arhiviranog klijenta dugme je onemogućeno.
- Kartica „Istorija odvoza: uskoro“ ostaje.

## 8. Podešavanja

- Nov odeljak „Navigacija“ u `app/(app)/podesavanja/page.tsx`: `NavAppToggle` (SegmentedControl: Google Maps / Waze).

---

## Mapa fajlova

```
supabase/migrations/20261202140000_pickup_status_merged.sql
supabase/migrations/20261202140100_pickups_and_route.sql
supabase/migrations/20261202140200_cron.sql
lib/supabase/database.types.ts                     (regenerisan)
lib/{dates.ts, labels.ts, navigation.ts}           (izmena)
lib/pickups/{types, queries, schema, errors, optimistic}.ts
lib/route/{optimize, geo, osrm, navigation-links, selection}.ts
lib/geolocation/{store, last-position}.ts
lib/preferences/nav-app.ts
app/actions/{pickups.ts, optimize.ts}
app/api/ruta/route.ts
app/(app)/page.tsx                                 (izmena)
app/(app)/danas/page.tsx
app/(app)/klijenti/actions.ts, [id]/page.tsx       (izmena)
app/(app)/podesavanja/{page.tsx, actions.ts}       (izmena)
components/route/{RouteScreen, RouteMapLazy, RouteMap, MapControls, StopPanel,
                  StatusSheet, UndoToast, NavigateButton, DanasScreen, SortableStopList}.tsx
components/route/{routePins.ts, useRouteGeometry.ts, useAutoOptimize.ts, useEnsureToday.ts}
components/pickups/{ScheduleOneOffDialog, UpcomingOneOffs}.tsx
components/settings/NavAppToggle.tsx
components/ui/icons.tsx                            (nove ikone)
.env.example                                       (OSRM_URL, opciono)
tasks/faza-2-ruta-i-danas.md                       (kopija ovog plana)
```

## Redosled implementacije

0. Kopiram plan u `tasks/faza-2-ruta-i-danas.md`. **Samo ovo radim posle odobrenja.** Sve ostalo tek na tvoj poseban zahtev.
1. Korak 0: `review_fixes`, tipovi, RPC `move_service_type`.
2. Migracija A.
3. Migracija B, SQL testovi, `get_advisors`, tipovi.
4. Migracija C (cron) i provera u `cron.job`.
5. `lib/` sloj (datumi, labele, optimizator, OSRM, linkovi, klijentska stanja).
6. Server Actions i `/api/ruta`.
7. Mapa rute, panel i statusi.
8. Danas i dnd-kit.
9. Jednokratni odvozi na stranici klijenta.
10. Podešavanja.
11. Provera.

## Van obima faze 2

- Offline rad i PWA
- Push obaveštenja
- Ekran Predstojeće usluge
- Kalendar i Istorija
- Više radnika (`route_days` je zajednički za sve)
- Masovno otkazivanje odvoza posle dužeg odsustva
- Brisanje `BaseTiles.tsx`, `page.html` i paketa `react-leaflet`

---

## Provera

**Automatski:**
- `npm run lint`, `npx tsc --noEmit`, `npm run build`. Build proverava i pravila za Suspense i kolačiće.
- Optimizator: privremeni `node --test` fajl u scratchpad-u (nije deo projekta). Proverava:
  - isti rezultat za isti ulaz
  - početak ostaje fiksan
  - rešenje nikad nije gore od „najbližeg suseda“
  - iste tačke su jedna do druge
  - nesimetrična matrica radi

**SQL preko MCP `execute_sql`**, svaki test u `begin; … rollback;`, pa baza ostaje nepromenjena:
1. Nedeljni raspored za današnji dan pravi odvoz; drugo pokretanje ne pravi novi.
2. Na N dana: anchor danas − 6 i N = 3 pravi odvoz. Anchor danas + 3 (negativna razlika) i anchor danas − 4 ne prave.
3. Pauziran raspored i arhiviran klijent ne dobijaju ništa.
4. Odvoz na čekanju od pre 2 dana prelazi na danas (`route_position` postaje null); juče preskočen ostaje.
5. Spajanje istog klijenta i tipa: ostaje najstariji, `merged_into_id` je postavljen, napomene su dopisane. Drugi tip usluge ostaje odvojen.
6. Dopuna od `route_days` reda na danas − 3, uz zaštitu po datumu nastanka rasporeda.
7. `set_pickup_status`: `DK010`, `DK011` i `DK014`; povratak na čekanje briše `completed_*`.
8. `set_route_order` sa delimičnim, dupliranim i stranim id-jevima daje redom 1..n.
9. `save_optimized_route` u auto režimu, dva puta zaredom: drugi put vraća false. Auto posle ručnog redosleda takođe vraća false.
10. `schedule_one_off`: `DK020`, `DK021`, `DK022` i `DK001`.
11. `archive_client` otkazuje samo odvoze na čekanju. Vraćanje iz arhive pa `prepare_today` ne pravi ponovo današnji odvoz.
12. Letnje i zimsko vreme: `'2026-03-28 23:30+00'` je u Beogradu 2026-03-29, a `'2026-10-24 22:30+00'` je 2026-10-25.
13. Kao `authenticated` (`set local role` + `request.jwt.claims` pravog korisnika): sve funkcije rade, a `completed_by` je popunjen. Kao `anon` sve pada.
14. Posle prvog prolaza u :05: `cron.job_run_details` prikazuje uspeh.

**Ručno** (`npm run dev`, Chrome DevTools → Sensors, lokacija 44.0128, 20.9114, i emulacija 375px). Pre toga dodaš 5–10 klijenata sa lokacijom i rasporedom koji pada danas.
1. Prvo otvaranje dana: ruta se optimizuje jednom. Posle reload-a se ne optimizuje ponovo.
2. Prevlačenje dok automatska optimizacija još traje: pobeđuje ručni redosled.
3. Sensors „Location unavailable“:
   - sa praznim localStorage ruta kreće iz centra, uz obaveštenje
   - sa sačuvanom pozicijom kreće od nje, uz poruku „nije računata od stvarne lokacije“
4. Pomeranje lokacije: mapa prati radnika. Ručno pomeranje mape gasi praćenje, a „Moja lokacija“ ga vraća. Posle više od 300 m i 60 s linija se računa ponovo, samo jednom.
5. DevTools „Block request URL“ za `router.project-osrm.org`: redosled po vazdušnoj liniji, isprekidana linija i obaveštenje.
6. Status:
   - „Odvezeno“: panel odmah prelazi na sledeću stanicu, „Poništi“ radi 5 s, a dvostruki dodir ne označava sledeću
   - „Drugo…“ radi sa svakim razlogom; za „Drugo“ je napomena obavezna
7. Danas:
   - prevlačenje mišem i dodirom (emulacija), dok lista i dalje skroluje
   - „Idi ovde sledeće“ i „Optimizuj ponovo“
   - završena stavka se vraća na čekanje ili dobija drugi status
8. `/` → `/klijenti` → `/`: mapa se ponovo pravi bez grešaka u konzoli, postoji samo jedan GPS watch, a poruka i meni su ugašeni.
9. Navigacija otvara Google Maps ili Waze, po izboru u Podešavanjima. Stanica bez lokacije otvara pretragu adrese.
10. Jednokratni odvoz:
    - za danas se odmah pojavljuje na mapi
    - za budući datum se vidi na stranici klijenta
    - prošli datum ili duplikat daju grešku
    - „Otkaži“ radi
11. Arhiviranje otkazuje odvoze na čekanju (nestaju sa mape). Vraćanje iz arhive ih ne vraća.
12. Prenos posle pola noći: u test transakciji ili sa test klijentom se napravi odvoz na čekanju sa jučerašnjim datumom, pa `prepareTodayAction`. Rezultat je oznaka „kasni 1 dan“ i spajanje.

## Rizici

- **Javni OSRM server nema garanciju rada.** Rezervni proračun održava aplikaciju upotrebljivom, a `OSRM_URL` omogućava drugi server.
- **Posle dužeg odsustva** svaki klijent ima po jedan zakasneli odvoz po tipu usluge (zbog spajanja). Masovnog otkazivanja nema u fazi 2.
- **GPS radi samo na localhost-u ili preko HTTPS-a.** Telefon preko lokalne mreže (http) neće dobiti lokaciju, što odgovara izabranom načinu testiranja.
- **Klijent sa nedeljnim rasporedom dodat uveče** dobija odvoz za taj dan, koji sutra postaje „kasni 1 dan“.
