-- Demo podaci za proveru faze 2 i rad na fazi 3.
--
-- Pokreće se samo uz potvrdu (MCP execute_sql ili Supabase SQL Editor).
-- Ponovno pokretanje ne pravi duplikate: ako već postoji klijent sa oznakom
-- [demo-faza-3] u napomeni, ništa se ne dodaje.
-- Sve se briše fajlom demo_brisanje.sql (po oznaci [demo-faza-3]).
--
-- Koristi samo šemu faza 1 i 2, pa radi i pre migracija faze 3.
-- Datumi se računaju od dana pokretanja (beogradsko vreme):
-- - 15 klijenata (ime počinje sa „Demo“), adrese iz demo_clients.sql i 3 nove
-- - 9 klijenata ima redovan odvoz danas: 8 sa lokacijom i 1 bez lokacije
-- - jedan klijent ima približnu lokaciju, jedan je firma samo sa jednokratnim uslugama
-- - jedan klijent je arhiviran pre 20 dana; njegov odvoz tog dana je otkazan zbog arhive
-- - istorija redovnih odvoza za 90 dana unazad: ~85 % odvezeno, ostalo preskočeno
--   (sa razlozima), nema otpada i otkazao klijent; mali deo je odvezen dan kasnije
-- - 9 prošlih jednokratnih usluga (jedna otkazana unapred) i 5 budućih, od toga 2 za sutra
-- - završeni odvozi imaju completed_at između 7 i 14 h i completed_by = radnik
-- Na kraju se poziva prepare_today(), pa današnji odvozi odmah postoje.
--
-- Koordinate su od Nominatim-a (OSM). Telefoni su izmišljeni.

do $$
declare
  v_marker constant text := '[demo-faza-3]';
  v_today constant date := public.belgrade_today();
  v_dow constant integer := extract(isodow from public.belgrade_today())::integer;
  -- Klijenti i rasporedi „postoje“ od pre 91 dan, da istorija ima smisla.
  v_since constant timestamptz := ((public.belgrade_today() - 91) + time '08:00') at time zone 'Europe/Belgrade';
  v_worker uuid;
  v_clients integer;
  v_schedules integer;
  v_history integer;
  v_past_one_offs integer;
  v_future_one_offs integer;
  v_today_pickups integer;
begin
  if exists (select 1 from public.clients c where strpos(c.notes, v_marker) > 0) then
    raise notice 'Demo podaci već postoje; ništa nije dodato.';
    return;
  end if;

  if (
    select count(*) from public.service_types st
    where st.name in ('Redovan otpad', 'Krupni otpad', 'Šut')
  ) < 3 then
    raise exception 'Nedostaje neki od tipova usluga: Redovan otpad, Krupni otpad, Šut.';
  end if;

  -- Radnik (jedini nalog); ako ga nema, completed_by ostaje prazno.
  select u.id into v_worker from auth.users u order by u.created_at limit 1;

  -- -------------------------------------------------------------------------
  -- Klijenti
  -- -------------------------------------------------------------------------

  insert into public.clients (
    client_type, full_name, company_name, address, settlement, building_type,
    entrance, floor, apartment_number, entry_code, phone, notes,
    latitude, longitude, location_accuracy, created_by, created_at, updated_at
  )
  select
    v.client_type::public.client_type, v.full_name, v.company_name, v.address, v.settlement,
    v.building_type::public.building_type, v.entrance, v.floor, v.apartment_number, v.entry_code,
    v.phone, concat_ws(' ', v.notes, v_marker),
    v.latitude, v.longitude, v.location_accuracy::public.location_accuracy,
    v_worker, v_since, v_since
  from (
    values
      ('household', 'Demo Milan Petrović', null, 'Kralja Petra I 12', 'Kragujevac', 'house',
        null, null, null, null, '+381600000301', null,
        44.0102915, 20.9158694, 'exact'),

      ('household', 'Demo Jelena Marković', null, 'Karađorđeva 30', 'Kragujevac', 'apartment_building',
        '2', '3', '12', '12', '+381600000302', 'Kanta je u ostavi pored lifta.',
        44.014492, 20.912863, 'exact'),

      ('business', 'Demo Dragan Ilić', 'Demo Pekara „Zlatni klas“', 'Svetozara Markovića 45', 'Kragujevac', 'house',
        null, null, null, null, '+38134000303', 'Ulaz za dostavu iz dvorišta.',
        44.015289, 20.917271, 'exact'),

      ('household', 'Demo Ana Jovanović', null, 'Kneza Miloša 10', 'Kragujevac', 'apartment_building',
        '1', '5', '18', '18', '+381600000304', null,
        44.007664, 20.905622, 'exact'),

      ('household', 'Demo Nikola Stanković', null, 'Lole Ribara 20', 'Kragujevac', 'house',
        null, null, null, null, '+381600000305', null,
        44.011999, 20.914435, 'exact'),

      ('business', 'Demo Mika Đorđević', 'Demo Kafe „Kod Mike“', 'Bulevar kraljice Marije 15', 'Kragujevac', 'apartment_building',
        null, 'prizemlje', null, null, '+381600000306', 'Lokal u prizemlju zgrade.',
        44.01373, 20.900774, 'exact'),

      ('household', 'Demo Marija Nikolić', null, 'Daničićeva 12', 'Kragujevac', 'apartment_building',
        'A', '2', '7', '7A', null, null,
        44.011194, 20.909846, 'exact'),

      ('household', 'Demo Stevan Radović', null, 'Kneza Mihaila 50', 'Kragujevac', 'house',
        null, null, null, null, '+381600000308', 'Pas u dvorištu, zvoniti.',
        44.0073412, 20.9077241, 'exact'),

      ('household', 'Demo Gordana Milošević', null, 'Kormanska 3', 'Korman', 'house',
        null, null, null, null, '+381600000309', null,
        44.047244, 20.988594, 'exact'),

      ('household', 'Demo Dragoljub Pavlović', null, 'Grošnica bb', 'Grošnica', 'house',
        null, null, null, null, '+381600000310', 'Kuća posle škole, zelena kapija.',
        43.9474631, 20.8822715, 'approximate'),

      ('business', 'Demo Milan Simić', 'Demo Građevinska firma „Temelj“', 'Vojvode Putnika 20', 'Kragujevac', 'house',
        null, null, null, null, '+38134000311', 'Samo jednokratni odvozi šuta.',
        44.0175933, 20.9109806, 'exact'),

      ('household', 'Demo Vesna Todorović', null, 'Desimirovačka bb', 'Desimirovac', 'house',
        null, null, null, null, '+381600000312', 'Lokacija još nije postavljena.',
        null, null, null),

      ('household', 'Demo Petar Lazić', null, 'Radoja Domanovića 10', 'Kragujevac', 'house',
        null, null, null, null, '+381600000313', null,
        44.0185086, 20.9075327, 'exact'),

      ('household', 'Demo Snežana Ristić', null, 'Save Kovačevića 15', 'Kragujevac', 'apartment_building',
        '1', '4', '16', '16', '+381600000314', 'Kese ostavlja ispred ulaza.',
        44.0152817, 20.9223340, 'exact'),

      ('household', 'Demo Zoran Kostić', null, 'Branka Radičevića 9', 'Kragujevac', 'house',
        null, null, null, null, '+381600000315', 'Odselio se.',
        44.0123891, 20.9134043, 'exact')
  ) as v (
    client_type, full_name, company_name, address, settlement, building_type,
    entrance, floor, apartment_number, entry_code, phone, notes,
    latitude, longitude, location_accuracy
  );
  get diagnostics v_clients = row_count;

  -- -------------------------------------------------------------------------
  -- Rasporedi
  -- -------------------------------------------------------------------------
  -- Nedeljni: offsets su dani od danas (0 = današnji dan u nedelji, 1 = sutrašnji…).
  -- Kad se pokrene u četvrtak, nijedan nedeljni raspored ne pada u nedelju (offset 3).
  -- Na N dana: anchor je pre više od 90 dana; shift 0 znači da termin pada danas.

  insert into public.client_schedules (
    client_id, service_type_id, recurrence_type, weekdays, interval_days, anchor_date,
    created_at, updated_at
  )
  select
    c.id,
    st.id,
    s.recurrence_type::public.recurrence_type,
    case
      when s.recurrence_type = 'weekly' then
        array(
          select distinct (((v_dow - 1 + k) % 7) + 1)::smallint
          from unnest(s.offsets) as k
          order by 1
        )
    end,
    s.interval_days::smallint,
    case
      when s.recurrence_type = 'interval' then
        v_today - s.interval_days * (90 / s.interval_days + 1) + s.shift
    end,
    v_since,
    v_since
  from (
    values
      ('Kralja Petra I 12',          'Redovan otpad', 'weekly',   array[0, 4],             null::integer, 0),
      ('Karađorđeva 30',             'Redovan otpad', 'weekly',   array[1, 4],             null,          0),
      ('Svetozara Markovića 45',     'Redovan otpad', 'weekly',   array[0, 2, 4],          null,          0),
      ('Kneza Miloša 10',            'Redovan otpad', 'interval', null::integer[],         3,             0),
      ('Lole Ribara 20',             'Krupni otpad',  'weekly',   array[0],                null,          0),
      ('Bulevar kraljice Marije 15', 'Redovan otpad', 'weekly',   array[0, 1, 2, 4, 5, 6], null,          0),
      ('Daničićeva 12',              'Redovan otpad', 'interval', null::integer[],         7,             2),
      ('Kneza Mihaila 50',           'Redovan otpad', 'weekly',   array[0],                null,          0),
      ('Kormanska 3',                'Krupni otpad',  'interval', null::integer[],         14,            5),
      ('Grošnica bb',                'Redovan otpad', 'weekly',   array[2],                null,          0),
      ('Desimirovačka bb',           'Redovan otpad', 'weekly',   array[0],                null,          0),
      ('Radoja Domanovića 10',       'Redovan otpad', 'interval', null::integer[],         2,             0),
      ('Save Kovačevića 15',         'Redovan otpad', 'weekly',   array[0, 5],             null,          0),
      ('Branka Radičevića 9',        'Redovan otpad', 'weekly',   array[1],                null,          0)
  ) as s (address, service_type, recurrence_type, offsets, interval_days, shift)
  join public.clients c on c.address = s.address and strpos(c.notes, v_marker) > 0
  join public.service_types st on st.name = s.service_type;
  get diagnostics v_schedules = row_count;

  -- Arhiviran klijent: pre 20 dana u 15 h (taj dan mu je bio termin, isti dan u nedelji kao sutra).
  update public.clients
  set archived_at = ((v_today - 20) + time '15:00') at time zone 'Europe/Belgrade'
  where address = 'Branka Radičevića 9' and strpos(notes, v_marker) > 0;

  -- -------------------------------------------------------------------------
  -- Istorija redovnih odvoza (90 dana unazad, bez današnjeg dana)
  -- -------------------------------------------------------------------------
  -- Ishod zavisi od md5 heša imena i datuma, pa je isti pri svakom pokretanju:
  -- 0–84 odvezeno, 85–90 preskočeno, 91–95 nema otpada, 96–99 otkazao klijent.
  -- Deo odvezenih (80–84) je završen dan kasnije, ako sutradan nije novi termin.

  with occurrences as (
    select
      s.id as schedule_id,
      s.client_id,
      s.service_type_id,
      c.full_name,
      c.archived_at,
      (c.archived_at at time zone 'Europe/Belgrade')::date as archived_day,
      d.day,
      lead(d.day) over (partition by s.id order by d.day) as next_day
    from public.client_schedules s
    join public.clients c on c.id = s.client_id and strpos(c.notes, v_marker) > 0
    cross join lateral (select v_today - i as day from generate_series(1, 90) as i) as d
    where d.day >= (s.created_at at time zone 'Europe/Belgrade')::date
      and (c.archived_at is null or d.day <= (c.archived_at at time zone 'Europe/Belgrade')::date)
      and (
        (s.recurrence_type = 'weekly' and extract(isodow from d.day)::smallint = any (s.weekdays))
        or (
          s.recurrence_type = 'interval'
          and d.day >= s.anchor_date
          and (d.day - s.anchor_date) % s.interval_days = 0
        )
      )
  ),
  rolled as (
    select
      o.*,
      (get_byte(h.bytes, 0) * 256 + get_byte(h.bytes, 1)) % 100 as roll,
      (get_byte(h.bytes, 2) * 256 + get_byte(h.bytes, 3)) % 420 as minute
    from occurrences o
    cross join lateral (select decode(md5(o.full_name || o.day::text), 'hex') as bytes) as h
  ),
  outcomes as (
    select
      r.*,
      case
        when r.day = r.archived_day then 'cancelled'
        when r.roll < 85 then 'picked_up'
        when r.roll <= 90 then 'skipped'
        when r.roll <= 95 then 'no_garbage'
        else 'cancelled'
      end as status,
      case
        when r.roll between 80 and 84
          and r.day + 1 < v_today
          and (r.next_day is null or r.next_day > r.day + 1)
          and (r.archived_day is null or r.day + 1 < r.archived_day)
        then r.day + 1
        else r.day
      end as done_day
    from rolled r
  ),
  finished as (
    select
      o.*,
      case
        when o.day = o.archived_day then o.archived_at
        else (o.done_day + time '07:00' + o.minute * interval '1 minute') at time zone 'Europe/Belgrade'
      end as completed_at
    from outcomes o
  )
  insert into public.pickups (
    client_id, service_type_id, source, schedule_id, planned_date, scheduled_date,
    status, skip_reason, skip_note, cancel_reason, completed_at, completed_by,
    created_at, updated_at
  )
  select
    f.client_id,
    f.service_type_id,
    'recurring'::public.pickup_source,
    f.schedule_id,
    f.day,
    f.done_day,
    f.status::public.pickup_status,
    case
      when f.status <> 'skipped' then null
      when f.roll = 85 then 'gate_locked'::public.skip_reason
      when f.roll in (86, 87) then 'nobody_home'::public.skip_reason
      when f.roll = 88 then 'no_access'::public.skip_reason
      else 'other'::public.skip_reason
    end,
    case when f.status = 'skipped' and f.roll in (89, 90) then 'Kanta nije bila izneta ispred kapije.' end,
    case
      when f.status <> 'cancelled' then null
      when f.day = f.archived_day then 'archived'::public.cancel_reason
      else 'client'::public.cancel_reason
    end,
    f.completed_at,
    v_worker,
    (f.day + time '00:05') at time zone 'Europe/Belgrade',
    f.completed_at
  from finished f;
  get diagnostics v_history = row_count;

  -- -------------------------------------------------------------------------
  -- Prošle jednokratne usluge (tip se razlikuje od rasporeda klijenta, pa nema spajanja)
  -- -------------------------------------------------------------------------

  insert into public.pickups (
    client_id, service_type_id, source, planned_date, scheduled_date,
    status, cancel_reason, completed_at, completed_by, notes, created_at, updated_at
  )
  select
    c.id,
    st.id,
    'one_off'::public.pickup_source,
    v_today - v.days_ago,
    v_today - v.days_ago,
    v.status::public.pickup_status,
    case when v.status = 'cancelled' then 'one_off'::public.cancel_reason end,
    t.completed_at,
    v_worker,
    v.notes,
    ((v_today - v.days_ago - 7) + time '18:00') at time zone 'Europe/Belgrade',
    t.completed_at
  from (
    values
      ('Vojvode Putnika 20',     'Šut',          80, 'picked_up',  'Šut posle rušenja zida.'),
      ('Vojvode Putnika 20',     'Šut',          52, 'picked_up',  null),
      ('Vojvode Putnika 20',     'Šut',          40, 'cancelled',  'Radovi odloženi.'),
      ('Vojvode Putnika 20',     'Šut',          30, 'picked_up',  null),
      ('Vojvode Putnika 20',     'Šut',           9, 'picked_up',  'Oko 2 m³.'),
      ('Karađorđeva 30',         'Krupni otpad', 45, 'picked_up',  'Stari ormar.'),
      ('Svetozara Markovića 45', 'Krupni otpad', 70, 'picked_up',  'Stara vitrina iz radnje.'),
      ('Save Kovačevića 15',     'Krupni otpad', 15, 'no_garbage', null),
      ('Kormanska 3',            'Šut',          25, 'picked_up',  null)
  ) as v (address, service_type, days_ago, status, notes)
  join public.clients c on c.address = v.address and strpos(c.notes, v_marker) > 0
  join public.service_types st on st.name = v.service_type
  cross join lateral (
    select case
      -- Otkazana jednokratna usluga je otkazana 3 dana unapred.
      when v.status = 'cancelled' then ((v_today - v.days_ago - 3) + time '10:15') at time zone 'Europe/Belgrade'
      else ((v_today - v.days_ago) + time '11:30') at time zone 'Europe/Belgrade'
    end as completed_at
  ) as t;
  get diagnostics v_past_one_offs = row_count;

  -- -------------------------------------------------------------------------
  -- Buduće jednokratne usluge (2 za sutra, za proveru push obaveštenja)
  -- -------------------------------------------------------------------------

  insert into public.pickups (
    client_id, service_type_id, source, planned_date, scheduled_date, notes
  )
  select
    c.id,
    st.id,
    'one_off'::public.pickup_source,
    v_today + v.days_ahead,
    v_today + v.days_ahead,
    v.notes
  from (
    values
      ('Vojvode Putnika 20',         'Šut',           1, 'Šut od renoviranja kupatila, oko 1 m³.'),
      ('Karađorđeva 30',             'Krupni otpad',  1, 'Stari kauč i dve fotelje.'),
      ('Kneza Mihaila 50',           'Šut',           4, null),
      ('Bulevar kraljice Marije 15', 'Krupni otpad',  7, 'Stari frižider iz lokala.'),
      ('Grošnica bb',                'Krupni otpad', 14, null)
  ) as v (address, service_type, days_ahead, notes)
  join public.clients c on c.address = v.address and strpos(c.notes, v_marker) > 0
  join public.service_types st on st.name = v.service_type;
  get diagnostics v_future_one_offs = row_count;

  -- -------------------------------------------------------------------------
  -- Današnji odvozi
  -- -------------------------------------------------------------------------

  perform public.prepare_today();

  select count(*) into v_today_pickups
  from public.pickups p
  join public.clients c on c.id = p.client_id and strpos(c.notes, v_marker) > 0
  where p.scheduled_date = v_today and p.status = 'pending';

  raise notice 'Demo podaci: % klijenata, % rasporeda, % redovnih odvoza u istoriji, % prošlih i % budućih jednokratnih usluga, % odvoza danas.',
    v_clients, v_schedules, v_history, v_past_one_offs, v_future_one_offs, v_today_pickups;
end
$$;
