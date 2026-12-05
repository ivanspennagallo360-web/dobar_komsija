-- Ispravke posle review-a faze 1.

-- Prava na tabele i brisanje indeksa su u 20261202130100_review_fixes_privileges.sql
-- (Supabase za njih traži potvrdu, pa se pokreću ručno u SQL Editor-u).

-- ---------------------------------------------------------------------------
-- 1. Datum prvog odvoza u razumnom opsegu
-- ---------------------------------------------------------------------------
-- Aplikacija proverava uži opseg (od 2020. do godinu dana unapred); ovo je granica
-- i za zahteve koji ne idu kroz formu.

alter table public.client_schedules
  add constraint client_schedules_anchor_date_range
  check (anchor_date is null or anchor_date between date '2000-01-01' and date '2100-12-31');

-- ---------------------------------------------------------------------------
-- 2. save_client: skriven tip usluge ne može na nov raspored
-- ---------------------------------------------------------------------------
-- Klijent koji već ima skriven tip ga zadržava (forma mu ga i dalje nudi).
-- Ista funkcija kao u initial_schema, plus provera na početku (errcode DK001).

create or replace function public.save_client(p_client jsonb, p_schedule jsonb default null)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := nullif(p_client ->> 'id', '')::uuid;
  v_service_type_id uuid;
begin
  if p_schedule is not null and jsonb_typeof(p_schedule) <> 'null' then
    v_service_type_id := (p_schedule ->> 'service_type_id')::uuid;
    if not exists (
      select 1 from public.service_types st
      where st.id = v_service_type_id and st.is_active
    ) and not exists (
      select 1 from public.client_schedules cs
      where cs.client_id = v_id and cs.service_type_id = v_service_type_id
    ) then
      raise exception 'Tip usluge je sakriven ili ne postoji.' using errcode = 'DK001';
    end if;
  end if;

  if v_id is null then
    insert into public.clients (
      client_type, full_name, company_name, address, settlement, building_type,
      entrance, floor, apartment_number, entry_code, phone, notes,
      latitude, longitude, location_accuracy
    )
    values (
      coalesce((p_client ->> 'client_type')::public.client_type, 'household'),
      p_client ->> 'full_name',
      p_client ->> 'company_name',
      p_client ->> 'address',
      coalesce(nullif(p_client ->> 'settlement', ''), 'Kragujevac'),
      coalesce((p_client ->> 'building_type')::public.building_type, 'house'),
      p_client ->> 'entrance',
      p_client ->> 'floor',
      p_client ->> 'apartment_number',
      p_client ->> 'entry_code',
      p_client ->> 'phone',
      p_client ->> 'notes',
      (p_client ->> 'latitude')::double precision,
      (p_client ->> 'longitude')::double precision,
      (p_client ->> 'location_accuracy')::public.location_accuracy
    )
    returning id into v_id;
  else
    update public.clients set
      client_type = coalesce((p_client ->> 'client_type')::public.client_type, 'household'),
      full_name = p_client ->> 'full_name',
      company_name = p_client ->> 'company_name',
      address = p_client ->> 'address',
      settlement = coalesce(nullif(p_client ->> 'settlement', ''), 'Kragujevac'),
      building_type = coalesce((p_client ->> 'building_type')::public.building_type, 'house'),
      entrance = p_client ->> 'entrance',
      floor = p_client ->> 'floor',
      apartment_number = p_client ->> 'apartment_number',
      entry_code = p_client ->> 'entry_code',
      phone = p_client ->> 'phone',
      notes = p_client ->> 'notes',
      latitude = (p_client ->> 'latitude')::double precision,
      longitude = (p_client ->> 'longitude')::double precision,
      location_accuracy = (p_client ->> 'location_accuracy')::public.location_accuracy
    where id = v_id;

    if not found then
      raise exception 'Klijent ne postoji.' using errcode = 'P0002';
    end if;
  end if;

  if p_schedule is null or jsonb_typeof(p_schedule) = 'null' then
    delete from public.client_schedules where client_id = v_id;
  else
    insert into public.client_schedules as cs (
      client_id, service_type_id, recurrence_type, weekdays, interval_days, anchor_date
    )
    values (
      v_id,
      v_service_type_id,
      (p_schedule ->> 'recurrence_type')::public.recurrence_type,
      case
        when jsonb_typeof(p_schedule -> 'weekdays') = 'array' then
          array(
            select distinct d.value::smallint
            from jsonb_array_elements_text(p_schedule -> 'weekdays') as d (value)
            order by 1
          )
      end,
      (p_schedule ->> 'interval_days')::smallint,
      (p_schedule ->> 'anchor_date')::date
    )
    on conflict (client_id) do update set
      service_type_id = excluded.service_type_id,
      recurrence_type = excluded.recurrence_type,
      weekdays = excluded.weekdays,
      interval_days = excluded.interval_days,
      anchor_date = excluded.anchor_date,
      -- Pauza rasporeda se ne menja iz forme klijenta.
      is_active = coalesce((p_schedule ->> 'is_active')::boolean, cs.is_active);
  end if;

  return v_id;
end;
$$;

revoke execute on function public.save_client(jsonb, jsonb) from public, anon;
grant execute on function public.save_client(jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. move_service_type: pomeranje tipa usluge u jednoj transakciji
-- ---------------------------------------------------------------------------
-- Ranije je aplikacija slala više nezavisnih UPDATE-ova; ako bi jedan pao ili bi
-- dva pomeranja išla u isto vreme, redosled je mogao da ostane polovično izmenjen.

create function public.move_service_type(p_id uuid, p_direction text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ids uuid[];
  v_index integer;
  v_target integer;
begin
  if p_direction is null or p_direction not in ('up', 'down') then
    raise exception 'Neispravan smer pomeranja.' using errcode = '22023';
  end if;

  -- Zaključava tipove usluga, da dva istovremena pomeranja ne pokvare redosled.
  perform 1 from public.service_types for update;

  select array_agg(st.id order by st.sort_order, st.name)
  into v_ids
  from public.service_types st;

  v_index := array_position(v_ids, p_id);
  if v_index is null then
    raise exception 'Tip usluge ne postoji.' using errcode = 'P0002';
  end if;

  v_target := case when p_direction = 'up' then v_index - 1 else v_index + 1 end;
  if v_target < 1 or v_target > cardinality(v_ids) then
    return; -- već je prvi ili poslednji
  end if;

  v_ids[v_index] := v_ids[v_target];
  v_ids[v_target] := p_id;

  -- Ponovo numeriše ceo redosled (10, 20, 30…) i menja samo redove koji su se pomerili.
  update public.service_types st
  set sort_order = t.ord * 10
  from unnest(v_ids) with ordinality as t (id, ord)
  where st.id = t.id
    and st.sort_order is distinct from t.ord * 10;
end;
$$;

revoke execute on function public.move_service_type(uuid, text) from public, anon;
grant execute on function public.move_service_type(uuid, text) to authenticated;
