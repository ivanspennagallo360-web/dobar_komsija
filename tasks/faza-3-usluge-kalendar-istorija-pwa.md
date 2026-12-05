# Faza 3: Usluge, Kalendar, Istorija, PWA, offline i push (Dobar Komšija)

## Kontekst

Faze 1 i 2 su gotove: klijenti, mapa, ruta, GPS, ekran Danas i jednokratni odvozi na stranici klijenta. U meniju su još sive stavke Predstojeće usluge, Kalendar i Istorija. Aplikacija radi samo lokalno, pa je radnik na terenu ne može koristiti.

Faza 3 je poslednja. Ona:
1. dodaje ekran Predstojeće usluge, sa brzim dodavanjem novog klijenta
2. dodaje mesečni Kalendar sa brojem klijenata po danu i listom za izabrani dan
3. dodaje Istoriju: zbir po klijentu, statistiku po danu, nedelji i mesecu, i mesečni izveštaj sa CSV izvozom
4. pravi PWA koja se instalira na telefon i radi bez interneta (današnji zadaci, statusi i ručni redosled), uz sinhronizaciju kad se veza vrati
5. šalje push obaveštenje dan pre svake predstojeće usluge
6. uvodi odsustvo klijenta (od–do) i otkazivanje pojedinačnog budućeg termina
7. postavlja aplikaciju na Vercel

**Posle odobrenja:** plan se samo čuva u `tasks/faza-3-usluge-kalendar-istorija-pwa.md`. Implementacija počinje tek kad je posebno zatražiš.

**Stanje** (provereno preko MCP-a i čitanjem koda, 2026-12-03):
- Primenjene su sve migracije faza 1 i 2, zaključno sa `phase2_review_fixes`.
- U bazi su 1 klijent, 0 rasporeda i 1 odvoz.
- `pg_cron` je uključen. `pg_net` je dostupan, ali nije uključen. `supabase_vault` je uključen. Edge funkcija nema.
- U kodu ne postoje service worker, manifest, IndexedDB ni push. Folder `public/` je prazan.
- `proxy.ts` matcher ne izuzima `/sw.js` i `/manifest.webmanifest`. Pregledač bi ih preusmerio na `/prijava`, pa se ne bi učitali.
- `set_pickup_status` prihvata samo današnji odvoz (`DK010`). Izmena napravljena bez interneta i poslata posle ponoći bi zato bila odbijena.
- `prepare_today` pravi odvoze samo do danas. Budući redovni termini ne postoje u bazi, pa ih Kalendar mora izračunati iz rasporeda.

---

## Odluke

### Tvoji odgovori

| # | Tema | Odluka |
|---|------|--------|
| 1 | Deploy | Vercel, besplatan plan, sa pravim HTTPS-om. Ja pripremam podešavanja i uputstvo; ti praviš nalog i povezuješ projekat |
| 2 | Telefon | Android (Chrome). Instalacija, push i offline se proveravaju tamo |
| 3 | Push, vreme | Dan ranije u 18:00. Usluga zakazana za sutra posle 18:00 dobija obaveštenje odmah |
| 4 | Push, oblik | Jedno zbirno obaveštenje po danu, npr. „Sutra: 3 usluge (2× Kabasti otpad, 1× Šut)“ |
| 5 | Novi klijent | Brzo dodavanje u formi „Zakaži uslugu“: ime, adresa, naselje, telefon |
| 6 | Predstojeće | Samo jednokratne usluge, od danas nadalje, grupisane po danu, uz filter po tipu |
| 7 | Kalendar, dan | Zakazivanje usluge za taj dan, otkazivanje budućeg redovnog termina, stvarni ishod za prošle dane |
| 8 | Istorija | Stubičasti grafikon (SVG i Tailwind, bez biblioteke) i tabela sa brojevima |
| 9 | Offline | Svi statusi, „Poništi“, „Vrati na čekanje“, prevlačenje i „Idi ovde sledeće“ |
| 10 | Dodaci | Odsustvo klijenta (od–do), mesečni izveštaj sa CSV izvozom |
| 11 | Ostaci | Korak 0: brisanje starih fajlova i stavke 7–15 iz review-a faze 2 |
| 12 | Ikonica | Tvoj logo (PNG, najmanje 512×512). Do tada ide privremena ikonica |
| 13 | Provere faze 2 | Rade se pre izmena faze 3 |
| 14 | Test podaci | Demo klijenti i 3 meseca odvoza, uz poseban fajl za brisanje. Oba se pokreću samo uz tvoju potvrdu |

### Odluke koje donosim sam (po preporuci)

**Offline i sinhronizacija**
- **Svaka izmena statusa i redosleda ide kroz lokalni red izmena, i kad ima interneta.** Tako postoji samo jedan put i nema dve logike koje se razlikuju. Red se čuva u `localStorage` (danas ima najviše oko 100 stanica, pa je to nekoliko desetina KB). Izmena se prikazuje odmah i šalje čim može.
- **Red se sažima pre slanja.** Za svaki odvoz šalje se samo poslednja izmena, sa vremenom kad je napravljena; za redosled samo poslednji. „Odvezeno“ pa „Poništi“ bez interneta zato na kraju ne šalje ništa.
- **Slanje ide preko Route Handler-a `POST /api/sinhronizacija`, ne preko Server Action.** Server Actions idu jedna po jedna, a sa `useOffline` ostaju da čekaju. Fetch vraća jasan odgovor za svaku izmenu.
- **Pravilo dana na serveru** (nova funkcija `apply_pickup_status`):
  - Izmena se primenjuje ako je napravljena istog dana kada je odvoz zakazan.
  - Izmena od juče, poslata danas, vraća odvoz na taj dan sa stvarnim vremenom. Ovo važi i ako ga je `prepare_today` u međuvremenu preneo ili spojio.
  - Izmena starija od 2 dana se odbija (`DK015`).
  - Ako je na serveru kasnija izmena istog odvoza, ostaje serverska, a radnik dobija poruku (`DK016`).
- **Bez Background Sync-a.** Izmene se šalju dok je aplikacija otvorena: odmah, kad se veza vrati, pri povratku u aplikaciju i na svakih 30 s dok red nije prazan. Service worker ne vidi `localStorage`, a za jednog radnika nema potrebe da podaci stignu dok je aplikacija zatvorena.
- **Pri odjavi se brišu lokalni podaci** (red, snimak dana i keširane stranice), jer sadrže adrese i telefone. Ako u redu ima neposlatih izmena, odjava prvo traži potvrdu.

**PWA i service worker**
- **Service worker je ručno pisan (`public/sw.js`), bez Serwist-a.** Ima oko 200 linija i nema novu zavisnost niti dodatak za Turbopack. Uključuje se samo u produkciji (`next build` + `next start` ili Vercel), jer bi keš u dev-u smetao HMR-u.
- **Uključuje se `experimental.useOffline`** (Next 16.4, `02-guides/offline-support.md`):
  - navigacija i Server Actions bez interneta čekaju vezu umesto da padnu
  - `useOffline()` daje stanje za traku „Nema interneta“
  - fallback u `<Suspense>` za mapu i Danas prikazuje sačuvani snimak dana kad nema interneta
- **Pločice mape:** keširaju se samo one koje su već prikazane, najviše 1500, sa CORS zahtevom (`crossOrigin`). OSM pravila ne dozvoljavaju unapred preuzimanje većeg područja.
- **Instalacija:** dugme „Instaliraj aplikaciju“ u Podešavanjima (`beforeinstallprompt`, radi na Android Chrome-u), uz uputstvo ako pregledač ne ponudi instalaciju. Manifest ima prečice „Danas“ i „Predstojeće usluge“.

**Push**
- **Slanje:** `pg_cron` svakih 15 minuta između 16 i 23 h po UTC-u poziva `POST /api/push/podsetnici` preko `pg_net`. Route Handler proverava da li je u Beogradu prošlo 18:00 i šalje preko `web-push` (Node).
  - Vercel cron na besplatnom planu radi jednom dnevno i nije tačan na sat, pa se ne koristi.
  - Supabase Edge funkcija bi tražila Deno verziju `web-push`-a, koja nije pouzdana.
- **Posle 18:00:** usluga zakazana za sutra pokreće slanje odmah, preko `after()` u akciji. `pg_cron` je rezerva.
- **Bez duplikata:** nova kolona `pickups.reminded_at`. Pre slanja se usluge atomski „preuzmu“ (`update … where reminded_at is null returning`), pa cron i `after()` ne šalju isto dva puta. Obaveštenje uvek sabira sve sutrašnje usluge i ima `tag` po danu, pa novo zamenjuje staro.
- **Ključevi:** `SUPABASE_SECRET_KEY` se koristi samo u push delu na serveru (`lib/supabase/admin.ts`, `server-only`). VAPID „subject“ je adresa aplikacije, ne tvoj email.

**Odsustvo i termini**
- **Nova vrednost `cancel_reason = 'absence'`** („Klijent odsutan“), da se u Istoriji razlikuje od „Otkazao klijent“.
- **Tokom odsustva** se ne prave redovni odvozi. Postojeći redovni odvozi na čekanju u tom periodu se otkazuju, uključujući i one koji kasne. Jednokratne usluge ostaju, uz upozorenje „Klijent je odsutan tog dana“.
- **Završetak odsustva danas** vraća na čekanje današnje odvoze otkazane zbog odsustva. Arhiviranje ih ne vraća, ali kod odsustva se razlog tačno zna.
- **Otkazan budući termin je red u `pickups`** sa `status = 'cancelled'` i `cancel_reason = 'client'`. Ne treba nova tabela: postojeći uslov u `prepare_today` već preskače termin koji ima red. „Vrati termin“ ga vraća na čekanje za taj dan.
- **„Pomeri datum“** za jednokratnu uslugu. Klijenti često pomeraju šut ili kabasti otpad, a podsetnik se tada šalje ponovo.

**Kalendar i Istorija**
- **Kalendar broji različite klijente po danu.** Budući dani se računaju iz rasporeda funkcijom `schedule_occurrences`. Istu funkciju koristi i `prepare_today`, pa Kalendar i stvarni odvozi uvek prate isto pravilo.
- **Statistika:**
  - „Odvoz“ znači `picked_up`
  - dan se računa po `scheduled_date`, tj. danu kad je odvoz stvarno završen
  - spojeni odvozi se ne broje
  - otkazivanja zbog arhive i otkazane jednokratne usluge ne ulaze u statistiku; „Otkazao klijent“ i „Klijent odsutan“ ulaze
- **Nedelja počinje ponedeljkom** (ISO).
- **CSV za Excel:** UTF-8 sa BOM (da se vide č, ć, š), separator `;`. Ćelije koje počinju sa `= + - @` dobijaju `'` ispred, da Excel ne izvrši formulu.
- **Boje i oblik grafikona** po dataviz smernicama, u tirkiznoj paleti. Ista paleta radi u svetloj i tamnoj temi.

**Deploy i bezbednost**
- **Region funkcija je `fra1`** (Frankfurt), pored Supabase-a (`eu-central-1`).
- **CSP bez nonce-a, samo u produkciji:**
  - nonce bi učinio sve stranice dinamičkim
  - `script-src` zato ostaje `'self' 'unsafe-inline'`
  - korist daju ostala pravila: `connect-src 'self'`, `frame-ancestors 'none'`, `img-src` samo za OSM, `object-src 'none'`
- **`.vercelignore`** izuzima `.env*.local`, `certificates/`, `tasks/` i `supabase/`, da tajni ključevi i dev sertifikat ne odu na Vercel.

---

## 1. Pre faze 3: demo podaci i provere faze 2

1. **`supabase/seed/demo_podaci.sql`** (pokreće se samo uz tvoju potvrdu; ponovno pokretanje ne pravi duplikate):
   - 15 klijenata sa adresama i koordinatama iz `demo_clients.sql` (Kragujevac i sela). Ime počinje sa „Demo“, a napomena sadrži oznaku `[demo-faza-3]`.
   - Mešavina rasporeda: nedeljni i na N dana. Bar 8 klijenata ima odvoz danas, za proveru rute.
   - Oko 90 dana odvoza unazad, sa realnom raspodelom: ~85% odvezeno, ostalo preskočeno (sa razlozima), nema otpada i otkazao klijent. `completed_at` je u radnom vremenu, a `completed_by` je radnik.
   - 5 budućih jednokratnih usluga, od toga 2 za sutra (za proveru push-a).
   - Koristi samo postojeću šemu, pa radi i pre migracija faze 3.
2. **Ručne provere faze 2** (1–12 iz `tasks/faza-2-ruta-i-danas.md`, odeljak „Provera → Ručno“), sa demo klijentima:
   - na računaru: `npm run dev` i Chrome DevTools → Sensors
   - na telefonu: `npm run dev:telefon`
   - Greške se ispravljaju pre koraka 0, da se zna da li je greška nova ili stara.
3. **`supabase/seed/demo_brisanje.sql`** briše sve što ima oznaku `[demo-faza-3]` (odvoze, odsustva, rasporede, klijente). Pokreće se na kraju, pre pravog rada, uz potvrdu. Ako MCP odbije `DELETE`, pokrećeš ga u SQL Editor-u.

## 2. Korak 0: ostaci i ojačavanje

**Brisanje:**
- `components/map/BaseTiles.tsx`
- `page.html`
- `npm uninstall react-leaflet`

**Review faze 2, stavke 7–15:**

| # | Šta | Kako |
|---|-----|------|
| 7 | Pravila iz RPC-a mogu da se zaobiđu direktnim REST pozivom | Funkcije koje menjaju `pickups` i `route_days` postaju `security definer`, sa proverom `auth.uid() is not null`. Izuzetak je `prepare_today`, koju poziva i cron. Zatim se `authenticated`-u oduzima INSERT i UPDATE na te dve tabele. Kod ne piše direktno u njih (provereno) |
| 8 | Nema ograničenja dužine u bazi | `check (char_length(...) <= 1000)` za `pickups.notes` i `skip_note` |
| 9 | OSRM keš skoro nikad ne pogađa | Matrica: početna tačka zaokružena na 3 decimale u ključu keša. Linija rute: bez `'use cache'` |
| 10 | Red za OSRM važi samo unutar jednog procesa | Na Vercel-u ostaje tako (jedan radnik). Upisano u Rizike; `OSRM_URL` omogućava sopstveni server |
| 11 | `routing_source = 'osrm'` za 0–1 stanicu | Tada se upisuje `null` |
| 12 | Neuspela automatska optimizacija se ne ponavlja | Kod greške dan se uklanja iz `handledDays` (`useAutoOptimize.ts`) |
| 13 | Odbijena GPS dozvola se ne vraća sama | `onLocate` ponovo pokreće watch kad je status `denied` (`lib/geolocation/store.ts`) |
| 14 | Dopuna propuštenih dana koristi današnji raspored | Ostaje kao poznato ponašanje. Odsustva će se poštovati i u dopuni (odeljak 3) |
| 15 | Performanse | `memo` na `StopPanel`; postojećem markeru se menja ikona umesto novog sloja (`RouteMap.tsx`); optimizator dobija vremenski budžet od 200 ms (`lib/route/optimize.ts`) |

**Migracije za korak 0:**
- `…_phase3_hardening.sql` (MCP): `security definer` funkcije i check ograničenja
- `…_phase3_hardening_privileges.sql`: `revoke insert, update on pickups, route_days from authenticated`. Supabase traži potvrdu za REVOKE na postojećim tabelama, a ti taj prozor ne vidiš u VS Code-u. Zato ovaj fajl pokrećeš u SQL Editor-u, po uputstvu korak po korak, a ja posle proverim `information_schema.role_table_grants`.

## 3. Baza (faza 3)

Pravila iz faza 1 i 2 važe i ovde:
- `set search_path = ''`
- `revoke execute … from public, anon` i `grant execute … to authenticated`
- eksplicitni GRANT-ovi za svaku novu tabelu
- funkcije koje pišu su `security definer` (posle koraka 0); funkcije koje samo čitaju su `security invoker`, pa važi RLS
- redosled zaključavanja: advisory lock `7351001`, pa red u `route_days`, pa odvozi

### Migracija A: `…_cancel_reason_absence.sql`

```sql
alter type public.cancel_reason add value if not exists 'absence';
```

Ide u posebnu migraciju, iz istog razloga kao `merged` u fazi 2: Postgres ne dozvoljava da se nova enum vrednost koristi u transakciji u kojoj je dodata.

### Migracija B: `…_phase3_schema.sql`

**Tabele i kolone:**
- **`client_absences`**:
  - kolone: `id`, `client_id → clients on delete cascade`, `start_date`, `end_date`, `note`, `created_by default auth.uid()`, `created_at`, `updated_at`
  - check `end_date >= start_date`, `end_date - start_date <= 365` i dužina napomene ≤ 500
  - indeks `(client_id, end_date)`
  - RLS select; `grant select to authenticated`. Upis ide samo preko RPC-a.
- **`push_subscriptions`**:
  - kolone: `id`, `user_id default auth.uid() → auth.users on delete cascade`, `endpoint unique`, `p256dh`, `auth`, `user_agent`, `created_at`, `last_success_at`
  - RLS: korisnik vidi, dodaje, menja i briše samo svoje redove
  - GRANT tačno prema politikama, pun pristup za `service_role`
- **`pickups.reminded_at timestamptz`**

**Funkcije:**

| Funkcija | Šta radi |
|----------|----------|
| `schedule_occurrences(p_from, p_to)` | Termini po rasporedu, kao tabela (`schedule_id, client_id, service_type_id, day`). Pravila su ista kao u `prepare_today`: aktivan raspored, klijent nije arhiviran, dan ≥ dan nastanka rasporeda, nedeljno ili na N dana (sa `dan >= anchor`), bez dana odsustva. `stable` |
| `prepare_today()` | Korak generisanja koristi `schedule_occurrences`. Novi korak posle prenosa: redovni odvozi na čekanju za klijente koji su danas odsutni postaju `cancelled` / `absence` |
| `apply_pickup_status(p_id, p_status, p_skip_reason, p_skip_note, p_marked_at)` | Pravilo dana iz odluka. Spojen odvoz istog dana se preusmerava na glavni. Greške `DK010`–`DK016`. Postojeća `set_pickup_status` postaje omotač sa `now()` |
| `cancel_occurrence(p_schedule_id, p_day)` | Budući termin (sutra do +1 godina) dobija red `cancelled` / `client`. `DK030` datum van opsega, `DK031` nije termin po rasporedu, `DK032` već otkazan |
| `restore_occurrence(p_id)` | Otkazan budući redovni termin (`client`) se vraća na čekanje za taj dan. `DK033` |
| `reschedule_one_off(p_id, p_date)` | Jednokratna usluga na čekanju dobija novi datum (danas do +1 godina) i `reminded_at = null`. Za današnji datum briše se `route_position`. `DK020`, `DK022` |
| `schedule_one_off_new_client(p_client jsonb, p_date, p_service_type_id, p_notes)` | U jednoj transakciji: `save_client(p_client, null)` pa `schedule_one_off`. Vraća `{client_id, pickup_id}` |
| `add_client_absence(p_client_id, p_start, p_end, p_note)` | Početak od danas, bez preklapanja. Otkazuje redovne odvoze na čekanju u periodu. `DK040` preklapanje, `DK041` neispravan period, `DK021` arhiviran klijent |
| `end_client_absence(p_id)` | Ako odsustvo još nije počelo, briše ga. Ako traje, `end_date = juče`, a današnji odvozi otkazani zbog odsustva vraćaju se na čekanje. `DK042` |
| `calendar_month(p_month)` | Po danu meseca: broj klijenata, odvezeno ili bez otpada, preskočeno, otkazano, na čekanju i broj jednokratnih. Prošli dan i danas: stvarni odvozi. Budući dan: projekcija i postojeći redovi (jednokratni, vraćeni i otkazani termini) |
| `calendar_day(p_day)` | Stavke dana sa podacima klijenta i tipom usluge, `pickup_id` (null za projektovani termin), `schedule_id`, `source`, status (`projected` za budući), razlozima i vremenom. Uz to i lista odsutnih klijenata |
| `pickup_stats(p_from, p_to, p_bucket)` | `day` / `week` / `month` → po periodu: odvezeno, nema otpada, preskočeno, otkazao klijent, odsutan |
| `pickup_stats_by_type(p_from, p_to)` | Odvezeno po tipu usluge |
| `client_pickup_totals()` | Po klijentu: ukupno odvezeno, ovog meseca, preskočeno, nema otpada, otkazano, poslednji odvoz, arhiviran |
| `monthly_report(p_month)` | Po klijentu i tipu usluge, brojevi po statusu za mesec. TypeScript od toga pravi tabelu i CSV |

Funkcije za čitanje su `stable security invoker`. Funkcije za izmene zaključavaju istim redom kao u fazi 2.

### Migracija C: `…_push_cron.sql` (posle deploy-a, kad postoji adresa)

```sql
create extension if not exists pg_net;
select cron.schedule('dk-push-reminders', '*/15 16-22 * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'dk_app_url') || '/api/push/podsetnici',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'dk_cron_secret'),
      'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000)
$$);
```

- 16–22 h po UTC-u pokriva 18:00–24:00 u Beogradu, i leti i zimi. Tačno vreme proverava Route Handler.
- Tajne `dk_app_url` i `dk_cron_secret` upisujem u Vault preko `execute_sql`. Nisu u fajlu migracije.

**Posle svake migracije:** `get_advisors` i `generate_typescript_types` → `lib/supabase/database.types.ts`.
- Advisor može upozoriti na `security definer` funkcije dostupne prijavljenima. To je namerno (stavka 7) i biće obrazloženo.
- Ako dozvola blokira `apply_migration`, odmah pitam, a ne na kraju.

## 4. Serverski sloj

**Pomoćne funkcije:**
- **`lib/dates.ts`**:
  - `MONTH_NAMES_SR`
  - `formatMonthSr` („decembar 2026.“)
  - `startOfMonthIso`, `addMonthsIso`, `startOfIsoWeek`
  - `monthGrid(month)` (6×7, od ponedeljka)
  - `formatWeekRangeSr`, `relativeDaySr` („Danas“ / „Sutra“ / „ponedeljak, 7. 12.“); ova se premešta iz `UpcomingOneOffs.tsx`
- **`lib/labels.ts`**: `absence: 'Klijent odsutan'` u `CANCEL_REASON_LABELS` (TypeScript to sam traži), labele za stat kategorije i period.
- **`lib/pickups/errors.ts`**: poruke za `DK015`, `DK016`, `DK030`–`DK033` i `DK040`–`DK042`.
- **`lib/revalidate.ts`**: `revalidateToday()` (iz `app/actions/pickups.ts`) i `revalidatePlanning(clientId?)` za `/predstojece`, `/kalendar`, `/istorija` i stranicu klijenta. Sve akcije za usluge i termine zovu oba.

**Upiti (`server-only`, svaki prvo `requireUser()`):**
- **`lib/pickups/queries.ts`**:
  - `getTodayRoute()` dobija `loadedAt` (vreme na serveru)
  - novo `getUpcomingServices()`: jednokratne usluge na čekanju od danas, sa klijentom, tipom i oznakom odsustva
  - novo `getClientHistory(clientId, limit)`: ukupno i poslednji odvozi
- **`lib/calendar/queries.ts`**: `getCalendarMonth`, `getCalendarDay`
- **`lib/history/queries.ts`**: `getStats(period)`, `getStatsByType`, `getClientTotals`, `getMonthlyReport`
- **`lib/clients/queries.ts`**:
  - `getClients()` dobija `absent_until`
  - `getClient()` dobija odsustva
  - novo `getSchedulingClients()`: aktivni klijenti za izbor u formi (id, ime ili firma, adresa)

**Server Actions** (zod, RPC, revalidacija, `ActionResult`; `useActionState` gde je forma):
- **`app/actions/services.ts`**:
  - `scheduleServiceAction`: postojeći klijent ili novi. Za novog geokodira preko `geocodeAddress` pre RPC-a, a ako adresa nije nađena, čuva bez lokacije uz poruku. Za sutra posle 18:00 poziva `after(() => sendDueReminders())`.
  - `rescheduleServiceAction`
  - `cancelOccurrenceAction`, `restoreOccurrenceAction`
  - `cancelOneOffAction` prelazi ovde iz `pickups.ts`
- **`app/actions/absences.ts`**: `addAbsenceAction`, `endAbsenceAction`
- **`app/actions/push.ts`**: `subscribePushAction(sub)` (upsert po `endpoint`), `unsubscribePushAction(endpoint)`, `sendTestPushAction()`
- **`app/actions/pickups.ts`**: `setPickupStatusAction` i `setRouteOrderAction` se brišu, jer to sada radi red izmena. `prepareTodayAction` ostaje.

**Route Handlers:**
- **`app/api/sinhronizacija/route.ts`** (`POST`):
  - bez prijave vraća 401 JSON
  - zod: najviše 200 izmena
  - izmene se primenjuju redom: status → `apply_pickup_status`; redosled → `set_route_order`, samo ako je za danas (inače se preskače)
  - vraća `{ results: [{ opId, ok, code?, message? }] }`
  - poziva `revalidateToday()`
- **`app/api/izvestaj/route.ts`** (`GET ?mesec=YYYY-MM`): CSV (`text/csv; charset=utf-8`, BOM, `;`, `Content-Disposition: attachment; filename="izvestaj-2026-12.csv"`). Kolone:
  - Klijent, Firma, Adresa, Naselje
  - Odvezeno po svakom tipu usluge
  - Odvezeno ukupno, Nema otpada, Preskočeno, Otkazano
- **`app/api/push/podsetnici/route.ts`** (`POST`): `Authorization: Bearer CRON_SECRET` sa poređenjem u konstantnom vremenu, zatim `sendDueReminders()`. Vraća broj poslatih.

**Push (`lib/push/`, `server-only`):**
- **`send.ts`**:
  - `sendDueReminders(now)`:
    - pre 18:00 u Beogradu ne radi ništa
    - „preuzima“ nepodsećene sutrašnje usluge na čekanju (ne za arhivirane)
    - pravi zbir svih sutrašnjih usluga: naslov „Sutra: N usluga“, a telo npr. „Kabasti otpad ×2, Šut ×1 · Petrović, Ilić i još 1“
    - šalje na svaku pretplatu (`TTL` 12 h, `tag` `usluge-YYYY-MM-DD`, `url` `/predstojece#YYYY-MM-DD`)
    - 404/410 brišu pretplatu; uspeh upisuje `last_success_at`
  - `sendTestPush(userId)`
- **`lib/supabase/admin.ts`**: klijent sa `SUPABASE_SECRET_KEY`, bez sesije. Koristi se samo u `lib/push/`.
- npm: `web-push` i `@types/web-push` (dev).

## 5. Offline: red izmena i snimak dana

**`lib/offline/`:**
- **`snapshot.ts`**: `dk:today:v1` = `{ day, savedAt, route, otherClients }`. Upisuje se kad stignu sveži podaci sa servera.
- **`outbox.ts`**:
  - prodavnica stanja po uzoru na `lib/theme.ts` (`useSyncExternalStore`, `storage` događaj), ključ `dk:outbox:v1`
  - izmena: `{ opId, kind: 'status' | 'order', day, at, payload, sentAt? }`
  - funkcije `enqueue`, `compact`, `markSent`, `drop`, `pendingCount`
- **`sync.ts`**: `flushOutbox()` sa samo jednim slanjem u isto vreme.
  - Okidači: nova izmena, `online`, povratak u aplikaciju, pokretanje, i na 30 s dok red nije prazan.
  - Mrežna greška → ponovni pokušaj sa rastućim razmakom.
  - 401 → izmene ostaju, poruka „Prijavi se ponovo da se izmene pošalju“.
  - Greška za jednu izmenu → izmena se uklanja, poruka iz `pickupErrorMessage`.
  - Uspeh → `router.refresh()`. Poslata izmena se iz prikaza uklanja tek kad stignu podaci sa servera noviji od trenutka slanja, pa se prikaz ne vraća na trenutak na staro.
- **`clear.ts`**: briše oba ključa i šalje poruku service worker-u da obriše keširane stranice.

**`components/route/useRouteStops.ts`** (isti izlaz, `{ stops, …derived, setStatus, reorder }`, pa `RouteScreen` i `DanasScreen` ostaju skoro isti):
- osnova je noviji od dva izvora: podaci sa servera (`loadedAt`) ili snimak za isti dan
- prikaz je ta osnova, pa redom primenjene izmene iz reda, kroz postojeći `routeReducer` (`lib/pickups/optimistic.ts`); `useOptimistic` se uklanja
- `setStatus` i `reorder` dodaju izmenu u red i pokreću slanje
- `markManualOrder` ostaje

**Prikaz:**
- **`components/offline/OfflineBanner.tsx`** u `AppShell`: „Nema interneta · N izmena čeka slanje“, „Šaljem izmene…“, „Sve je sačuvano“ (kratko). Koristi `useOffline()` i broj izmena u redu.
- **Snimak od juče** (bez interneta posle ponoći): traka „Prikazani su podaci od <dan>. Poveži se na internet da se pripremi današnji dan.“ Označavanje i dalje radi, a server primenjuje pravilo dana.
- **`OfflineRouteFallback.tsx`**: fallback za `<Suspense>` na `/` i `/danas`. Kad nema interneta i postoji snimak, prikazuje `RouteScreen` ili `DanasScreen` iz snimka; inače postojeći skeleton.
- Bez interneta su „Optimizuj ponovo“ i „Zakaži“ onemogućeni, uz natpis „Traži internet“. Ostale forme čekaju vezu (`useOffline`) i pokazuju „Čeka internet…“.
- **`LogoutButton`:** ako ima neposlatih izmena, prvo potvrda; zatim `clear.ts`, pa odjava.

## 6. PWA

- **`app/manifest.ts`**:
  - `name` „Dobar Komšija“, `short_name` „Komšija“, `lang` `sr-Latn`
  - `start_url` `/`, `scope` `/`, `display` `standalone`
  - `background_color` `#f4f7f7`, `theme_color` `#ffffff`
  - ikonice 192, 512 i 512 maskable
  - prečice Danas (`/danas`) i Predstojeće usluge (`/predstojece`)
- **Ikonice (`public/icons/`):**
  - privremene: znak `recycle` na tirkiznoj podlozi; PNG 192, 512, maskable 512, `apple-icon` 180 i jednobojni `badge-96` za traku obaveštenja
  - pravim ih jednom iz SVG-a skriptom u scratchpad-u
  - kad pošalješ logo, zamenim ih istim postupkom
  - `app/icon.png` i `app/apple-icon.png` po Next konvenciji
- **`public/sw.js`** (verzija u imenu keša, stari keševi se brišu pri aktivaciji):
  - `/_next/static/*`: prvo keš
  - navigacija na `/` i `/danas`: prvo mreža (rok 5 s), pa keširana stranica. Ne kešira se odgovor koji je preusmerenje ili `/prijava`.
  - ostale navigacije bez interneta: keširana `/offline` stranica
  - `tile.openstreetmap.org`: keš, pa osvežavanje u pozadini; najviše 1500, najstarije se brišu
  - `/api/*`, RSC zahtevi i sve što nije GET idu samo preko mreže
  - `push` → `showNotification` (ikonica, `badge`, `tag`, `data.url`)
  - `notificationclick` → fokusira otvoren prozor i otvara `url`, ili otvara novi prozor
  - poruka `clear-user-data` → briše keš stranica
- **`app/offline/page.tsx`**: statična stranica „Nema interneta. Mapa i Danas rade i bez interneta.“, sa linkovima.
- **`components/pwa/ServiceWorkerRegistrar.tsx`** u root layout-u: `register('/sw.js', { scope: '/', updateViaCache: 'none' })`, samo u produkciji.
- **`components/pwa/InstallButton.tsx`** i **`components/pwa/PushToggle.tsx`** u Podešavanjima.
  - `PushToggle` stanja: nije podržano, blokirano (uputstvo kako da se dozvoli), isključeno, uključeno.
  - `PushToggle` dugmad: „Uključi obaveštenja“ (dozvola se traži na dodir), „Pošalji probno“, „Isključi“.
- **`next.config.ts`:**
  - `experimental.useOffline: true`
  - headeri za `/sw.js`: `Cache-Control: no-cache, no-store, must-revalidate` i CSP `default-src 'self'; connect-src 'self' https://tile.openstreetmap.org; script-src 'self'`. `connect-src` je potreban jer pločice preuzima sam service worker.
  - CSP za stranice, samo u produkciji
- **`proxy.ts` matcher** izuzima `sw.js`, `manifest.webmanifest`, `icons/`, `offline` i `api/push/podsetnici`.
- **`components/map/leaflet.ts`:** sloj pločica dobija `crossOrigin: true`. Bez toga keš čuva „neprozirne“ odgovore, koji u Chrome-u zauzimaju mnogo prostora.

## 7. Predstojeće usluge (`/predstojece`)

- **`app/(app)/predstojece/page.tsx`**: naslov u statičnom delu; lista u `<Suspense>`.
- **`components/services/UpcomingServices.tsx`**:
  - grupe po danu (`relativeDaySr`), svaka sa sidrom `#YYYY-MM-DD` (za klik na push)
  - čipovi za filter po tipu usluge
  - stavka: ime ili firma, adresa, tip, napomena i oznaka „Klijent je odsutan tog dana“
  - radnje: „Detalji klijenta“, „Pomeri datum“, „Otkaži“ (potvrda)
  - prazno stanje: „Nema zakazanih usluga.“
- **`components/services/ScheduleServiceDialog.tsx`** zamenjuje `ScheduleOneOffDialog`, pa ga koriste Predstojeće, Kalendar i stranica klijenta:
  - Prvi korak: „Postojeći klijent“ sa pretragom (`lib/search.ts`, bez obzira na kvačice) ili „Novi klijent“ (Domaćinstvo/Firma, ime ili naziv firme, adresa, naselje sa `<datalist>`, telefon).
  - Zatim: datum (danas do +1 godina, može biti unapred izabran), tip usluge, napomena.
  - Na stranici klijenta i iz Kalendara klijent ili datum može već biti izabran.
  - Posle čuvanja novog klijenta: „Klijent je dodat. Lokacija: približna, proveri pin“, uz link na izmenu.
- **`components/services/RescheduleDialog.tsx`**
- **`components/pickups/UpcomingOneOffs.tsx`** (stranica klijenta) koristi novi dijalog i „Pomeri datum“.
- **`lib/navigation.ts`**: `/predstojece`, `/kalendar` i `/istorija` dobijaju `ready: true`.

## 8. Kalendar (`/kalendar?mesec=YYYY-MM&dan=YYYY-MM-DD`)

- **`app/(app)/kalendar/page.tsx`**: `searchParams` se čita unutar `<Suspense>` (pravilo za partial prefetching). Mesec i dan imaju odvojene Suspense granice, pa promena dana ne učitava ponovo mrežu meseca.
- **`components/calendar/MonthCalendar.tsx`**:
  - zaglavlje: ‹ mesec ›, dugme „Danas“
  - Pon–Ned, 6×7 ćelija; ćelija je `<Link>` sa `scroll={false}`
  - ćelija ima broj dana i broj klijenata
  - prošli dani imaju oznaku: zeleni ✓ kad je sve odvezeno ili bez otpada, žuta tačka kad ima preskočenih ili otkazanih
  - današnji dan ima prsten, a dani drugog meseca su bledi
  - ćelija ima `aria-label`, npr. „5. decembar, 7 klijenata, sve završeno“
- **`components/calendar/DayPanel.tsx`**: na telefonu je ispod mreže, a na računaru desno.
  - Naslov dana, zbirovi i dugme „Zakaži uslugu za ovaj dan“ (od danas nadalje).
  - Stavke: ime, adresa, tip, izvor (redovni/jednokratni) i status, ili „Planirano“ za budući termin.
  - Radnje po stavci:
    - budući redovni termin: „Otkaži termin“
    - otkazan budući termin: „Vrati termin“
    - buduća jednokratna usluga: „Pomeri datum“ i „Otkaži“
    - danas: link „Otvori Danas“
    - prošli dan: samo prikaz, sa razlogom i vremenom
  - Odeljak „Odsutni (N)“ sa imenima i datumom povratka.

## 9. Odsustvo klijenta

- **Stranica klijenta, kartica „Odsustvo“:**
  - trenutno odsustvo („Odsutan do 15. 12. 2026.“) i buduća odsustva
  - „Dodaj odsustvo“ otvara `AbsenceDialog` (od, do, napomena)
  - „Ukloni“ ili „Završi danas“, uz potvrdu i objašnjenje šta se vraća
  - prošla odsustva u skupljenom delu
- **Lista klijenata:** oznaka „Odsutan“ na `ClientCard` i filter „Odsutni“ u `ClientsBrowser`.
- **Mapa i Danas:** odsutni klijenti ne dolaze u rutu, jer im se odvozi otkazuju u bazi. Prekidač „Svi klijenti“ ih prikazuje sivo.

## 10. Istorija (`/istorija`)

- **`app/(app)/istorija/page.tsx`**: tabovi preko `?pogled=statistika|klijenti|izvestaj` (`SegmentedControl` od linkova). Sadržaj je u `<Suspense>`.
- **Statistika** (`?period=dan|nedelja|mesec`):
  - kartice: ovaj period u odnosu na prethodni, npr. „Ovog meseca 87 odvoza · prošlog 80“
  - **`components/charts/BarChart.tsx`** (serverska komponenta, SVG): poslednjih 14 dana, 12 nedelja ili 12 meseci
    - stub je „Odvezeno“, a uz njega je tanji pokazatelj problema (preskočeno ili otkazano)
    - vrednosti su na stubu ili u `<title>`
    - ispod je tabela sa svim brojevima, za čitače ekrana i tačne vrednosti
  - tabela „Po tipu usluge“ za izabrani period
- **Po klijentu:** pretraga, prekidač „Prikaži arhivirane“, sortiranje po ukupnom broju ili imenu. Kolone: ukupno odvezeno, ovog meseca, preskočeno, poslednji odvoz. Red vodi na stranicu klijenta.
- **Mesečni izveštaj** (`?mesec=YYYY-MM`, podrazumevano prošli mesec): izbor meseca, tabela po klijentu sa kolonama po tipu usluge, red sa zbirom i dugme „Preuzmi CSV“ (`/api/izvestaj`).
- **Stranica klijenta:** umesto „Istorija odvoza: uskoro“ ide kartica `ClientHistory`: ukupno odvezeno, poslednji odvoz i 10 poslednjih (datum, tip, status, razlog), uz link „Cela istorija“.
- **`app/(app)/klijenti/[id]/istorija/page.tsx`**: svi odvozi klijenta, grupisani po mesecu, uz zbir po mesecu.

## 11. Podešavanja

Novi odeljci u `app/(app)/podesavanja/page.tsx`:
- **Aplikacija:** `InstallButton` („Instalirana“ kad je `display-mode: standalone`)
- **Obaveštenja:** `PushToggle` i objašnjenje „Dan pre svake usluge u 18:00“

## 12. Deploy na Vercel

**Šta radiš ti** (uputstvo korak po korak dajem u tom trenutku):
1. Napraviš Vercel nalog (Hobby).
2. U terminalu pokreneš `npx vercel login` i `npx vercel link`. Ovo traži prijavu u pregledaču, pa to ne mogu ja.
3. U Vercel Dashboard → Settings → Environment Variables dodaš promenljive sa spiska ispod. Vrednosti su u `.env.local`, a `SUPABASE_SECRET_KEY` kopiraš iz Supabase Dashboard → Settings → API Keys.
4. U Supabase Dashboard → Authentication → URL Configuration:
   - Site URL postaviš na adresu sa Vercel-a
   - u Redirect URLs dodaš `http://localhost:3000/**` i `https://192.168.1.9:3000/**`
5. Pošalješ logo kad bude spreman.

**Šta radim ja:**
- `vercel.json` sa `"regions": ["fra1"]`, i `.vercelignore`
- VAPID ključevi (`npx web-push generate-vapid-keys`) i `CRON_SECRET` (nasumičan) upisujem direktno u `.env.local`, bez ispisa u terminalu
- `.env.example` dobija nove ključeve:
  ```
  NEXT_PUBLIC_VAPID_PUBLIC_KEY=
  VAPID_PRIVATE_KEY=
  VAPID_SUBJECT=            # https://<adresa-aplikacije>
  CRON_SECRET=
  SUPABASE_SECRET_KEY=      # samo server, samo push
  ```
- `npx vercel deploy --prod` posle tvoje prijave (ili ga ti pokreneš, ako komanda bude blokirana)
- Vault tajne `dk_app_url` i `dk_cron_secret`, pa migracija C, pa provera u `cron.job_run_details`
- README: odeljak „Deploy“ (kako se pušta nova verzija, spisak promenljivih)

---

## Mapa fajlova

```
supabase/seed/{demo_podaci.sql, demo_brisanje.sql}
supabase/migrations/…_phase3_hardening.sql
supabase/migrations/…_phase3_hardening_privileges.sql      (SQL Editor)
supabase/migrations/…_cancel_reason_absence.sql
supabase/migrations/…_phase3_schema.sql
supabase/migrations/…_push_cron.sql
lib/supabase/{database.types.ts (regenerisan), admin.ts}
lib/{dates.ts, labels.ts, navigation.ts}                   (izmena)
lib/revalidate.ts
lib/pickups/{queries.ts, errors.ts, types.ts}              (izmena)
lib/clients/queries.ts                                     (izmena)
lib/calendar/queries.ts
lib/history/{queries.ts, csv.ts}
lib/offline/{snapshot.ts, outbox.ts, sync.ts, clear.ts}
lib/push/send.ts
lib/route/{osrm.ts, optimize.ts}                           (stavke 9, 15)
lib/geolocation/store.ts                                   (stavka 13)
app/manifest.ts, app/icon.png, app/apple-icon.png, app/offline/page.tsx
app/layout.tsx                                             (ServiceWorkerRegistrar)
app/actions/{services.ts, absences.ts, push.ts}
app/actions/pickups.ts                                     (izmena)
app/api/{sinhronizacija, izvestaj, push/podsetnici}/route.ts
app/(app)/{predstojece, kalendar, istorija}/page.tsx
app/(app)/klijenti/[id]/{page.tsx (izmena), istorija/page.tsx}
app/(app)/podesavanja/page.tsx                             (izmena)
components/services/{UpcomingServices, ScheduleServiceDialog, RescheduleDialog}.tsx
components/calendar/{MonthCalendar, DayPanel}.tsx
components/history/{StatsView, ClientTotals, MonthlyReport, ClientHistory}.tsx
components/charts/BarChart.tsx
components/clients/{AbsenceCard, AbsenceDialog}.tsx; ClientCard, ClientsBrowser (izmena)
components/offline/{OfflineBanner, OfflineRouteFallback}.tsx
components/pwa/{ServiceWorkerRegistrar, InstallButton, PushToggle}.tsx
components/route/{useRouteStops.ts, useAutoOptimize.ts, StopPanel.tsx, RouteMap.tsx}  (izmena)
components/map/leaflet.ts                                  (crossOrigin)
components/layout/{AppShell, LogoutButton}.tsx             (izmena)
components/pickups/UpcomingOneOffs.tsx                     (izmena; ScheduleOneOffDialog se briše)
components/ui/icons.tsx                                    (nove ikone: download, bell, wifiOff, install)
public/sw.js, public/icons/*
next.config.ts, proxy.ts, vercel.json, .vercelignore, .env.example, README.md
tasks/faza-3-usluge-kalendar-istorija-pwa.md               (kopija ovog plana)
```

Briše se:
- `components/map/BaseTiles.tsx`
- `page.html`
- `components/pickups/ScheduleOneOffDialog.tsx`
- paket `react-leaflet`

## Redosled implementacije

0. Kopiram plan u `tasks/faza-3-usluge-kalendar-istorija-pwa.md`. **Samo ovo radim posle odobrenja.** Sve ostalo tek na tvoj poseban zahtev.
1. Demo podaci (uz potvrdu), pa ručne provere faze 2 i ispravke.
2. Korak 0: brisanja, `phase3_hardening` i stavke 7–15 u kodu; SQL Editor fajl za REVOKE.
3. Migracije A i B, SQL testovi, `get_advisors`, tipovi.
4. `lib/` sloj (datumi, labele, upiti, revalidacija).
5. Offline: snimak, red izmena, `/api/sinhronizacija`, `useRouteStops`, traka, fallback.
6. PWA: manifest, ikonice, `sw.js`, registracija, `next.config.ts`, `proxy.ts`.
7. Predstojeće usluge i novi dijalog za zakazivanje.
8. Kalendar.
9. Odsustvo.
10. Istorija, izveštaj i CSV, istorija na stranici klijenta.
11. Push: pretplate, slanje, Podešavanja, `/api/push/podsetnici`.
12. Deploy na Vercel, Vault tajne, migracija C.
13. Provera (ispod).
14. Brisanje demo podataka (uz potvrdu), pre pravog rada.

## Van obima

- Plaćanje i naplata
- SMS i Viber poruke klijentima
- Više radnika i drugi gradovi (`route_days` i red izmena su predviđeni za jednog radnika)
- iPhone kao glavni uređaj (osnovno radi, ali se ne proverava posebno)
- Background Sync i preuzimanje mape unapred za rad bez interneta
- Promena i reset lozinke
- Sopstveni OSRM server

---

## Provera

**Automatski:**
- `npm run lint`, `npx tsc --noEmit`, `npm run build`. Build proverava i pravila za Suspense i `searchParams`.
- Privremeni `node --test` fajl u scratchpad-u (nije deo projekta). Proverava:
  - sažimanje reda izmena (poslednja izmena po odvozu; „Odvezeno“ pa „Poništi“ daje praznu listu)
  - primenu izmena na snimak
  - `monthGrid` za mesec koji počinje nedeljom i za februar prestupne godine
  - CSV: `;`, navodnike, nove redove i zaštitu od formula
  - zbir za push poruku

**SQL preko MCP `execute_sql`**, svaki test u `begin; … rollback;`:
1. `schedule_occurrences` daje iste dane kao `prepare_today` za nedeljni i za raspored na N dana, i preskače dane odsustva.
2. `prepare_today` otkazuje (`absence`) današnji redovni odvoz odsutnog klijenta, i onaj koji kasni. Jednokratni ostaje.
3. `apply_pickup_status`:
   - današnja izmena radi isto kao `set_pickup_status`
   - izmena od juče za odvoz koji je prenet i spojen vraća ga na juče, sa `completed_at = p_marked_at`, a glavni odvoz ostaje na čekanju
   - izmena od pre 3 dana daje `DK015`
   - starija izmena posle novije serverske daje `DK016`
4. `cancel_occurrence` sutra pa `prepare_today` sutra (simulirano) ne pravi odvoz. `restore_occurrence` ga vraća. `DK030`–`DK033`.
5. `reschedule_one_off` briše `reminded_at`; duplikat daje `DK022`.
6. `schedule_one_off_new_client`: kad drugi korak padne (sakriven tip), klijent se ne pravi.
7. `add_client_absence`: preklapanje daje `DK040`. `end_client_absence` u toku vraća današnje odvoze otkazane zbog odsustva.
8. `calendar_month` i `calendar_day`: prošli dan prikazuje stvarne statuse; budući dan prikazuje projekciju bez otkazanih termina i bez odsutnih; broj klijenata je broj različitih klijenata.
9. `pickup_stats`: spojeni se ne broje; nedelja počinje ponedeljkom; zbirovi se poklapaju sa `client_pickup_totals`.
10. Kao `authenticated`: direktan `update pickups` pada (stavka 7), a RPC-ovi rade. Kao `anon` sve pada.
11. `push_subscriptions`: korisnik ne vidi tuđe pretplate.
12. Dva istovremena „preuzimanja“ podsetnika: samo jedno dobija redove.

**Ručno, na računaru** (`npm run build && npm run start`, Chrome DevTools):
1. Application → Manifest: nema grešaka i aplikacija može da se instalira. Service worker je aktivan.
2. Network „Offline“ na Danas:
   - traka „Nema interneta“
   - „Odvezeno“, „Drugo…“, „Poništi“ i prevlačenje rade
   - reload prikazuje stranicu iz keša sa izmenama
   - posle „Online“ izmene odlaze, traka kaže „Sve je sačuvano“, a baza ima tačna vremena
3. Offline: `/` → `/danas` → `/` radi, mapa prikazuje već viđene pločice, a linija rute je isprekidana.
4. Odjava sa neposlatom izmenom traži potvrdu, a posle odjave nema podataka u Application → Local Storage i Cache Storage.
5. Predstojeće:
   - zakazivanje za postojećeg i za novog klijenta (tačna i nepoznata adresa)
   - filter po tipu, „Pomeri datum“, „Otkaži“
   - upozorenje za odsutnog klijenta
6. Kalendar:
   - brojevi i oznake prošlih dana se slažu sa Istorijom
   - „Otkaži termin“ i „Vrati termin“ za budući dan
   - „Zakaži uslugu za ovaj dan“
   - prelazak na drugi mesec
7. Odsustvo od danas: klijent nestaje iz rute i iz Kalendara za te dane. „Završi danas“ ga vraća.
8. Istorija: grafikoni za dan, nedelju i mesec u svetloj i tamnoj temi, na 375px; tabela po klijentu; CSV se otvara u Excel-u sa ispravnim slovima i kolonama.

**Ručno, na telefonu** (Android, Chrome, adresa sa Vercel-a):
1. Instalacija iz Podešavanja ili iz menija pregledača; ikonica na početnom ekranu; otvara se bez trake pregledača.
2. Uključivanje obaveštenja i „Pošalji probno“ stiže i kad je aplikacija zatvorena. Dodir otvara aplikaciju.
3. Demo usluga za sutra: obaveštenje stiže posle 18:00 (ili posle ručnog poziva `/api/push/podsetnici` sa tajnom). Nova usluga za sutra zakazana posle 18:00 stiže odmah i zamenjuje staro obaveštenje.
4. Režim rada u avionu tokom obilaska:
   - označavanje i redosled rade
   - GPS radi
   - po povratku signala sve se pošalje bez otvaranja drugih ekrana
5. Ruta, Navigacija i GPS rade preko pravog HTTPS-a (ponavljanje provera 1, 6 i 9 iz faze 2).

## Rizici

- **`experimental.useOffline` je eksperimentalan.** Ako napravi problem, isključuje se. Red izmena za statuse radi i bez njega, jer ide preko običnog fetch-a.
- **Keširan HTML stranice sadrži podatke iz trenutka keširanja.** Zato se prikaz uvek spaja sa novijim snimkom i redom izmena. Proveriti posle svakog deploy-a da stari HTML i dalje nalazi svoje JS fajlove; statični keš ih čuva.
- **Javni OSRM server i red čekanja po procesu** (stavka 10). Na Vercel-u svaka instanca ima svoj red; za jednog radnika je to prihvatljivo.
- **Push zavisi od Google-ovog push servisa i od toga da Android ne „uspava“ Chrome.** Uštede baterije mogu da zakasne obaveštenje. U uputstvu: isključiti optimizaciju baterije za Chrome.
- **`SUPABASE_SECRET_KEY` na Vercel-u** zaobilazi RLS. Koristi se samo u `lib/push/` i nikad ne ide u pregledač (`server-only`).
- **Demo podaci u pravoj bazi.** Imaju oznaku `[demo-faza-3]` i brišu se pre pravog rada (korak 14). Ako se zaborave, ostaju u Istoriji.
- **Besplatni Vercel i Supabase planovi.** Supabase pauzira projekat posle 7 dana bez aktivnosti. Svakodnevni rad ga drži aktivnim, a interni cron se možda ne računa kao aktivnost, pa duža pauza u radu (npr. odmor) može da ga uspava.
