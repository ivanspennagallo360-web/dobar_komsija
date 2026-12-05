-- Probni podaci: 12 klijenata na pravim adresama u Kragujevcu i okolnim selima.
-- Koordinate su dobijene od Nominatim-a (OSM). Telefoni su izmišljeni.
-- Mešavina: kuća/zgrada, domaćinstvo/firma, nedeljni raspored i raspored na N dana,
-- jedan klijent sa približnom lokacijom i jedan bez lokacije.
--
-- Pokreće se samo uz potvrdu. Ponovno pokretanje ne pravi duplikate.

do $$
begin
  if exists (
    select 1 from public.clients
    where full_name = 'Milan Petrović' and address = 'Kralja Petra I 12'
  ) then
    raise notice 'Probni klijenti već postoje; ništa nije dodato.';
    return;
  end if;

  insert into public.clients (
    client_type, full_name, company_name, address, settlement, building_type,
    entrance, floor, apartment_number, entry_code, phone, notes,
    latitude, longitude, location_accuracy
  )
  values
    ('household', 'Milan Petrović', null, 'Kralja Petra I 12', 'Kragujevac', 'house',
      null, null, null, null, '+381600000101', null,
      44.0102915, 20.9158694, 'exact'),

    ('household', 'Jelena Marković', null, 'Karađorđeva 30', 'Kragujevac', 'apartment_building',
      '2', '3', '12', '12', '+381600000102', 'Kanta je u ostavi pored lifta.',
      44.014492, 20.912863, 'exact'),

    ('business', 'Dragan Ilić', 'Pekara „Zlatni klas“', 'Svetozara Markovića 45', 'Kragujevac', 'house',
      null, null, null, null, '+38134000103', 'Ulaz za dostavu iz dvorišta.',
      44.015289, 20.917271, 'exact'),

    ('household', 'Ana Jovanović', null, 'Kneza Miloša 10', 'Kragujevac', 'apartment_building',
      '1', '5', '18', '18', '+381600000104', null,
      44.007664, 20.905622, 'exact'),

    ('household', 'Nikola Stanković', null, 'Lole Ribara 20', 'Kragujevac', 'house',
      null, null, null, null, '+381600000105', null,
      44.011999, 20.914435, 'exact'),

    ('business', 'Mika Đorđević', 'Kafe „Kod Mike“', 'Bulevar kraljice Marije 15', 'Kragujevac', 'apartment_building',
      null, 'prizemlje', null, null, '+381600000106', 'Lokal u prizemlju zgrade.',
      44.01373, 20.900774, 'exact'),

    ('household', 'Marija Nikolić', null, 'Daničićeva 12', 'Kragujevac', 'apartment_building',
      'A', '2', '7', '7A', null, null,
      44.011194, 20.909846, 'exact'),

    ('household', 'Stevan Radović', null, 'Kneza Mihaila 50', 'Kragujevac', 'house',
      null, null, null, null, '+381600000108', 'Pas u dvorištu, zvoniti.',
      44.0073412, 20.9077241, 'exact'),

    ('household', 'Gordana Milošević', null, 'Kormanska 3', 'Korman', 'house',
      null, null, null, null, '+381600000109', null,
      44.047244, 20.988594, 'exact'),

    ('household', 'Dragoljub Pavlović', null, 'Grošnica bb', 'Grošnica', 'house',
      null, null, null, null, '+381600000110', 'Kuća posle škole, zelena kapija.',
      43.9474631, 20.8822715, 'approximate'),

    ('business', 'Milan Simić', 'Građevinska firma „Temelj“', 'Vojvode Putnika 20', 'Kragujevac', 'house',
      null, null, null, null, '+38134000111', 'Samo jednokratni odvozi šuta.',
      44.0175933, 20.9109806, 'exact'),

    ('household', 'Vesna Todorović', null, 'Desimirovačka bb', 'Desimirovac', 'house',
      null, null, null, null, '+381600000112', 'Lokacija još nije postavljena.',
      null, null, null);

  insert into public.client_schedules (
    client_id, service_type_id, recurrence_type, weekdays, interval_days, anchor_date
  )
  select c.id, st.id, s.recurrence_type::public.recurrence_type, s.weekdays, s.interval_days, s.anchor_date
  from (
    values
      ('Kralja Petra I 12',          'Redovan otpad', 'weekly',   array[1, 4]::smallint[],             null::smallint, null::date),
      ('Karađorđeva 30',             'Redovan otpad', 'weekly',   array[2, 5]::smallint[],             null,           null),
      ('Svetozara Markovića 45',     'Redovan otpad', 'weekly',   array[1, 3, 5]::smallint[],          null,           null),
      ('Kneza Miloša 10',            'Redovan otpad', 'interval', null::smallint[],                    3,              date '2026-12-01'),
      ('Lole Ribara 20',             'Krupni otpad',  'weekly',   array[3]::smallint[],                null,           null),
      ('Bulevar kraljice Marije 15', 'Redovan otpad', 'weekly',   array[1, 2, 3, 4, 5, 6]::smallint[], null,           null),
      ('Daničićeva 12',              'Redovan otpad', 'interval', null::smallint[],                    7,              date '2026-12-03'),
      ('Kneza Mihaila 50',           'Redovan otpad', 'weekly',   array[4]::smallint[],                null,           null),
      ('Kormanska 3',                'Krupni otpad',  'interval', null::smallint[],                    14,             date '2026-12-07'),
      ('Grošnica bb',                'Redovan otpad', 'weekly',   array[6]::smallint[],                null,           null),
      ('Desimirovačka bb',           'Redovan otpad', 'weekly',   array[2]::smallint[],                null,           null)
  ) as s (address, service_type, recurrence_type, weekdays, interval_days, anchor_date)
  join public.clients c on c.address = s.address and c.archived_at is null
  join public.service_types st on st.name = s.service_type;

  raise notice 'Dodato 12 probnih klijenata.';
end
$$;
