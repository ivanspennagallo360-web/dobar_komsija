-- Korak 0 faze 3: ojačavanje funkcija za odvoze i rutu (stavke 7, 8 i 11 iz review-a faze 2).
--
-- 1. Funkcije koje menjaju pickups i route_days postaju security definer i same proveravaju
--    prijavu (auth.uid() is not null, inače 42501). Kad se authenticated-u oduzmu INSERT i
--    UPDATE na te dve tabele (20261204120100_phase3_hardening_privileges.sql, ručno u SQL
--    Editor-u, tek POSLE ove migracije), pravila iz funkcija (samo današnji odvoz, razlog za
--    preskočeno, redosled zaključavanja…) više ne mogu da se zaobiđu direktnim REST pozivom.
--    Izuzetak je prepare_today: zove je i pg_cron (kao postgres, bez prijave), pa nema
--    proveru prijave. Pravo izvršavanja i dalje ima samo authenticated.
-- 2. Dužina napomena u bazi: pickups.notes i pickups.skip_note najviše 1000 znakova.
--    Aplikacija dozvoljava 500. Spajanje (prepare_today) i otkazivanje (cancel_one_off)
--    dopisuju napomene, pa rezultat skraćuju na 1000, da ograničenje nikad ne obori posao.
-- 3. save_optimized_route prima routing_source = null: za 0–1 stanicu sa lokacijom ruta se
--    ne računa. Parametar dobija default null, pa ga aplikacija tada ne šalje.
--
-- Funkcije se menjaju sa create or replace i istim tipovima parametara, pa njihova prava
-- (revoke od public i anon, grant za authenticated) ostaju kakva su bila. Funkcije za
-- čitanje (belgrade_today) i one koje ne diraju odvoze (save_client, move_service_type)
-- ostaju security invoker. Sve funkcije imaju set search_path = '' i pune nazive objekata.

-- ---------------------------------------------------------------------------
-- 1. Dužina napomena
-- ---------------------------------------------------------------------------

alter table public.pickups
  add constraint pickups_notes_length check (char_length(notes) <= 1000),
  add constraint pickups_skip_note_length check (char_length(skip_note) <= 1000);

-- ---------------------------------------------------------------------------
-- 2. prepare_today (security definer, bez provere prijave zbog pg_cron-a)
-- ---------------------------------------------------------------------------

create or replace function public.prepare_today()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := public.belgrade_today();
  v_last date;
  v_from date;
  v_created integer := 0;
  v_carried integer := 0;
  v_merged integer := 0;
begin
  -- Cron i aplikacija ne pripremaju dan u isto vreme.
  perform pg_advisory_xact_lock(7351001);

  insert into public.route_days (day) values (v_today) on conflict (day) do nothing;
  perform 1 from public.route_days rd where rd.day = v_today for update;

  -- Od dana posle poslednjeg pripremljenog (ili danas), ali najviše 14 dana unazad.
  select max(rd.day) into v_last from public.route_days rd where rd.prepared_at is not null;
  v_from := greatest(least(coalesce(v_last + 1, v_today), v_today), v_today - 13);

  -- 1. Generisanje iz aktivnih rasporeda klijenata koji nisu arhivirani,
  --    za dane od kad raspored postoji. Propušteni dani dobijaju scheduled_date = danas.
  insert into public.pickups (
    client_id, service_type_id, source, schedule_id, planned_date, scheduled_date
  )
  select s.client_id, s.service_type_id, 'recurring', s.id, d.day, v_today
  from (select v_from + i as day from generate_series(0, v_today - v_from) as i) as d
  join public.client_schedules s on s.is_active
  join public.clients c on c.id = s.client_id and c.archived_at is null
  where d.day >= (s.created_at at time zone 'Europe/Belgrade')::date
    and (
      (s.recurrence_type = 'weekly' and extract(isodow from d.day)::smallint = any (s.weekdays))
      or (
        s.recurrence_type = 'interval'
        -- U Postgres-u je -3 % 3 = 0, pa je uslov dan >= anchor obavezan.
        and d.day >= s.anchor_date
        and (d.day - s.anchor_date) % s.interval_days = 0
      )
    )
    -- Isti planirani odvoz iz ranijeg rasporeda (npr. raspored obrisan pa vraćen).
    and not exists (
      select 1
      from public.pickups p
      where p.client_id = s.client_id
        and p.service_type_id = s.service_type_id
        and p.planned_date = d.day
        and p.source = 'recurring'
    )
  on conflict (schedule_id, planned_date) do nothing;
  get diagnostics v_created = row_count;

  -- 2. Prenos: nedovršeno („Na čekanju“) prelazi na danas, na kraj rute.
  update public.pickups p
  set scheduled_date = v_today,
      route_position = null
  from public.clients c
  where c.id = p.client_id
    and c.archived_at is null
    and p.status = 'pending'
    and p.scheduled_date < v_today;
  get diagnostics v_carried = row_count;

  -- 3. Spajanje: po klijentu i tipu usluge ostaje jedan odvoz na čekanju.
  --    Prednost: najstariji planirani datum, pa jednokratni, pa ranije napravljen, pa id.
  --    Napomene spojenih odvoza se dopisuju na odvoz koji ostaje (najviše 1000 znakova).
  with ranked as (
    select
      p.id,
      p.notes,
      first_value(p.id) over w as keeper_id,
      row_number() over w as rn
    from public.pickups p
    where p.scheduled_date = v_today
      and p.status = 'pending'
    window w as (
      partition by p.client_id, p.service_type_id
      order by p.planned_date, (p.source = 'one_off') desc, p.created_at, p.id
    )
  ),
  losers as (
    select r.id, r.keeper_id, r.rn, nullif(btrim(r.notes), '') as notes
    from ranked r
    where r.rn > 1
  ),
  keeper_notes as (
    update public.pickups k
    set notes = left(concat_ws(E'\n', nullif(btrim(k.notes), ''), n.extra), 1000)
    from (
      select l.keeper_id, string_agg(l.notes, E'\n' order by l.rn) as extra
      from losers l
      where l.notes is not null
      group by l.keeper_id
    ) as n
    where k.id = n.keeper_id
    returning k.id
  )
  update public.pickups m
  set status = 'merged',
      merged_into_id = l.keeper_id,
      route_position = null
  from losers l
  where m.id = l.id;
  get diagnostics v_merged = row_count;

  update public.route_days set prepared_at = now() where day = v_today;

  return jsonb_build_object(
    'day', v_today,
    'from', v_from,
    'created', v_created,
    'carried', v_carried,
    'merged', v_merged
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. set_route_order
-- ---------------------------------------------------------------------------

create or replace function public.set_route_order(p_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := public.belgrade_today();
begin
  if auth.uid() is null then
    raise exception 'Prijava je obavezna.' using errcode = '42501';
  end if;

  insert into public.route_days (day) values (v_today) on conflict (day) do nothing;
  perform 1 from public.route_days rd where rd.day = v_today for update;
  perform 1 from public.pickups p
  where p.scheduled_date = v_today and p.status = 'pending'
  for update;

  with requested as (
    select t.id, min(t.ord) as ord
    from unnest(coalesce(p_ids, '{}'::uuid[])) with ordinality as t (id, ord)
    group by t.id
  ),
  ordered as (
    select
      p.id,
      row_number() over (
        order by r.ord nulls last, p.route_position nulls last, p.planned_date, p.created_at, p.id
      ) as pos
    from public.pickups p
    left join requested r on r.id = p.id
    where p.scheduled_date = v_today
      and p.status = 'pending'
  )
  update public.pickups p
  set route_position = o.pos::smallint
  from ordered o
  where p.id = o.id
    and p.route_position is distinct from o.pos::smallint;

  update public.route_days set ordered_at = now() where day = v_today;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. save_optimized_route (routing_source može biti null)
-- ---------------------------------------------------------------------------

create or replace function public.save_optimized_route(
  p_ids uuid[],
  p_start_lat double precision,
  p_start_lng double precision,
  p_start_source text,
  p_routing_source text default null,
  p_auto boolean default false
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := public.belgrade_today();
  v_ordered_at timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Prijava je obavezna.' using errcode = '42501';
  end if;
  if p_start_source is null or p_start_source not in ('gps', 'last_known', 'default') then
    raise exception 'Neispravan izvor početne tačke.' using errcode = '22023';
  end if;
  -- null: ruta se nije računala (0–1 stanica sa lokacijom).
  if p_routing_source is not null and p_routing_source not in ('osrm', 'straight_line') then
    raise exception 'Neispravan način računanja rute.' using errcode = '22023';
  end if;

  insert into public.route_days (day) values (v_today) on conflict (day) do nothing;
  select rd.ordered_at into v_ordered_at
  from public.route_days rd
  where rd.day = v_today
  for update;

  if coalesce(p_auto, false) and v_ordered_at is not null then
    return false;
  end if;

  perform public.set_route_order(p_ids);

  update public.route_days
  set optimized_at = now(),
      start_latitude = p_start_lat,
      start_longitude = p_start_lng,
      start_source = p_start_source,
      routing_source = p_routing_source
  where day = v_today;

  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. set_pickup_status
-- ---------------------------------------------------------------------------
-- Greške: 42501 nema prijave, DK010 odvoz nije današnji, DK011 traži se 'merged',
-- DK012 odvoz je spojen, DK013 klijent je arhiviran (nijedna promena), DK014 preskočeno
-- bez razloga (ili „Drugo“ bez napomene), P0002 odvoz ne postoji.
-- route_position se ne dira, pa se „Vrati na čekanje“ vraća na staro mesto.

create or replace function public.set_pickup_status(
  p_id uuid,
  p_status public.pickup_status,
  p_skip_reason public.skip_reason default null,
  p_skip_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pickup record;
  v_note text := nullif(btrim(p_skip_note), '');
begin
  if auth.uid() is null then
    raise exception 'Prijava je obavezna.' using errcode = '42501';
  end if;
  if p_status is null then
    raise exception 'Status je obavezan.' using errcode = '22023';
  end if;
  if p_status = 'merged' then
    raise exception 'Status „Spojeno“ se ne bira ručno.' using errcode = 'DK011';
  end if;

  select p.id, p.status, p.scheduled_date, c.archived_at
  into v_pickup
  from public.pickups p
  join public.clients c on c.id = p.client_id
  where p.id = p_id
  for update of p;

  if not found then
    raise exception 'Odvoz ne postoji.' using errcode = 'P0002';
  end if;
  if v_pickup.status = 'merged' then
    raise exception 'Odvoz je spojen sa drugim odvozom.' using errcode = 'DK012';
  end if;
  if v_pickup.archived_at is not null then
    raise exception 'Klijent je arhiviran; status njegovog odvoza se ne menja.' using errcode = 'DK013';
  end if;
  if v_pickup.scheduled_date <> public.belgrade_today() then
    raise exception 'Status može da se menja samo za današnje odvoze.' using errcode = 'DK010';
  end if;
  if p_status = 'skipped'
     and (p_skip_reason is null or (p_skip_reason = 'other' and v_note is null)) then
    raise exception 'Preskočen odvoz traži razlog.' using errcode = 'DK014';
  end if;

  if p_status = 'pending' then
    if v_pickup.status = 'pending' then
      return;
    end if;

    update public.pickups
    set status = 'pending',
        completed_at = null,
        completed_by = null,
        skip_reason = null,
        skip_note = null,
        cancel_reason = null
    where id = p_id;
  else
    -- Ponovljen isti status (npr. dvostruki dodir) ne menja vreme završetka.
    if v_pickup.status = p_status and p_status <> 'skipped' then
      return;
    end if;

    update public.pickups
    set status = p_status,
        completed_at = now(),
        completed_by = auth.uid(),
        skip_reason = case when p_status = 'skipped' then p_skip_reason end,
        skip_note = case when p_status = 'skipped' then v_note end,
        cancel_reason = case when p_status = 'cancelled' then 'client'::public.cancel_reason end
    where id = p_id;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. schedule_one_off
-- ---------------------------------------------------------------------------
-- Greške: 42501 nema prijave, DK020 datum van opsega (od danas do godinu dana unapred),
-- DK021 klijent je arhiviran ili ne postoji, DK001 tip usluge je sakriven ili ne postoji,
-- DK022 već postoji isti odvoz na čekanju (isti klijent, tip i datum).

create or replace function public.schedule_one_off(
  p_client_id uuid,
  p_date date,
  p_service_type_id uuid,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := public.belgrade_today();
  v_notes text := nullif(btrim(p_notes), '');
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Prijava je obavezna.' using errcode = '42501';
  end if;
  if p_date is null or p_date < v_today or p_date > (v_today + interval '1 year')::date then
    raise exception 'Datum mora biti od danas do godinu dana unapred.' using errcode = 'DK020';
  end if;

  -- Isti ključ kao prepare_today: provera duplikata i upis idu bez preplitanja.
  perform pg_advisory_xact_lock(7351001);

  if not exists (
    select 1 from public.clients c
    where c.id = p_client_id and c.archived_at is null
  ) then
    raise exception 'Klijent je arhiviran ili ne postoji.' using errcode = 'DK021';
  end if;

  if not exists (
    select 1 from public.service_types st
    where st.id = p_service_type_id and st.is_active
  ) then
    raise exception 'Tip usluge je sakriven ili ne postoji.' using errcode = 'DK001';
  end if;

  if exists (
    select 1 from public.pickups p
    where p.client_id = p_client_id
      and p.service_type_id = p_service_type_id
      and p.scheduled_date = p_date
      and p.status = 'pending'
  ) then
    raise exception 'Već postoji isti odvoz na čekanju.' using errcode = 'DK022';
  end if;

  insert into public.pickups (
    client_id, service_type_id, source, planned_date, scheduled_date, notes
  )
  values (p_client_id, p_service_type_id, 'one_off', p_date, p_date, v_notes)
  returning id into v_id;

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. cancel_one_off
-- ---------------------------------------------------------------------------
-- Greške: 42501 nema prijave, P0002 odvoz ne postoji, DK023 odvoz ne može da se otkaže.

create or replace function public.cancel_one_off(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := public.belgrade_today();
  v_pickup record;
  v_heir uuid;
begin
  if auth.uid() is null then
    raise exception 'Prijava je obavezna.' using errcode = '42501';
  end if;

  -- Isti redosled zaključavanja kao prepare_today: ključ, dan rute, pa odvozi.
  perform pg_advisory_xact_lock(7351001);
  insert into public.route_days (day) values (v_today) on conflict (day) do nothing;
  perform 1 from public.route_days rd where rd.day = v_today for update;

  select p.source, p.status, p.scheduled_date, p.route_position
  into v_pickup
  from public.pickups p
  where p.id = p_id
  for update;

  if not found then
    raise exception 'Odvoz ne postoji.' using errcode = 'P0002';
  end if;
  if v_pickup.source <> 'one_off'
     or v_pickup.status <> 'pending'
     or v_pickup.scheduled_date < v_today then
    raise exception 'Ovaj odvoz ne može da se otkaže.' using errcode = 'DK023';
  end if;

  -- Odvozi spojeni u ovaj (npr. redovan odvoz istog klijenta i tipa usluge istog dana)
  -- ne smeju da nestanu sa njim. Najstariji se vraća na čekanje i preuzima njegovo
  -- mesto u ruti, a ostali se spajaju u njega. Prednost je ista kao u prepare_today.
  select m.id
  into v_heir
  from public.pickups m
  where m.merged_into_id = p_id
  order by m.planned_date, (m.source = 'one_off') desc, m.created_at, m.id
  limit 1
  for update;

  if v_heir is not null then
    -- Napomene ostalih spojenih prelaze na naslednika (najviše 1000 znakova).
    update public.pickups h
    set notes = left(concat_ws(E'\n', nullif(btrim(h.notes), ''), n.extra), 1000)
    from (
      select string_agg(nullif(btrim(m.notes), ''), E'\n' order by m.planned_date, m.created_at, m.id) as extra
      from public.pickups m
      where m.merged_into_id = p_id
        and m.id <> v_heir
    ) as n
    where h.id = v_heir
      and n.extra is not null;

    update public.pickups
    set status = 'pending',
        merged_into_id = null,
        scheduled_date = v_pickup.scheduled_date,
        route_position = v_pickup.route_position
    where id = v_heir;

    update public.pickups
    set merged_into_id = v_heir
    where merged_into_id = p_id;
  end if;

  update public.pickups
  set status = 'cancelled',
      cancel_reason = 'one_off',
      completed_at = now(),
      completed_by = auth.uid(),
      route_position = null
  where id = p_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. archive_client
-- ---------------------------------------------------------------------------
-- Vraća broj otkazanih odvoza. Vraćanje iz arhive ostaje običan update i ne vraća
-- otkazane odvoze. Greške: 42501 nema prijave, P0002 klijent ne postoji.

create or replace function public.archive_client(p_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := public.belgrade_today();
  v_cancelled integer := 0;
begin
  if auth.uid() is null then
    raise exception 'Prijava je obavezna.' using errcode = '42501';
  end if;

  -- Isti redosled zaključavanja kao prepare_today i set_route_order: ključ, dan rute,
  -- pa odvozi. Bez dana rute bi istovremena promena redosleda mogla da zaključa iste
  -- odvoze obrnutim redom (deadlock).
  perform pg_advisory_xact_lock(7351001);
  insert into public.route_days (day) values (v_today) on conflict (day) do nothing;
  perform 1 from public.route_days rd where rd.day = v_today for update;

  update public.clients
  set archived_at = now()
  where id = p_id and archived_at is null;

  if not found then
    if not exists (select 1 from public.clients c where c.id = p_id) then
      raise exception 'Klijent ne postoji.' using errcode = 'P0002';
    end if;
    return 0; -- već je arhiviran
  end if;

  update public.pickups
  set status = 'cancelled',
      cancel_reason = 'archived',
      completed_at = now(),
      completed_by = auth.uid(),
      route_position = null
  where client_id = p_id
    and status = 'pending';
  get diagnostics v_cancelled = row_count;

  return v_cancelled;
end;
$$;
