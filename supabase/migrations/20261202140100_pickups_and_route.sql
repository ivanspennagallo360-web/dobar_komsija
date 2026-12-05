-- Faza 2: današnji odvozi, redosled rute i statusi.
--
-- Pravila iz faze 1:
-- - funkcije su security invoker i imaju set search_path = ''
-- - posle svake funkcije: revoke execute … from public, anon; grant execute … to authenticated
-- - nova tabela dobija eksplicitne GRANT-ove (vidi api_grants.sql)
--
-- Sve funkcije koje menjaju današnju rutu prvo zaključaju red u route_days za danas,
-- pa tek onda odvoze. Isti redosled zaključavanja znači da nema deadlock-a.

-- ---------------------------------------------------------------------------
-- pickups: spajanje i mesto u ruti
-- ---------------------------------------------------------------------------

alter table public.pickups
  -- Spojen odvoz pokazuje na odvoz koji je ostao (status 'merged').
  add column merged_into_id uuid references public.pickups (id) on delete restrict,
  -- Mesto među današnjim odvozima na čekanju; null ide na kraj.
  add column route_position smallint;

alter table public.pickups
  add constraint pickups_merged_check check ((status = 'merged') = (merged_into_id is not null)),
  add constraint pickups_merged_not_self check (merged_into_id <> id),
  add constraint pickups_route_position_check check (route_position > 0);

create index pickups_merged_into_id_idx on public.pickups (merged_into_id);

-- ---------------------------------------------------------------------------
-- route_days: jedan red po danu
-- ---------------------------------------------------------------------------

create table public.route_days (
  day date primary key,
  -- Kada je prepare_today poslednji put prošao za ovaj dan.
  prepared_at timestamptz,
  -- Poslednja promena redosleda (ručna ili optimizacijom).
  ordered_at timestamptz,
  -- Poslednja optimizacija.
  optimized_at timestamptz,
  start_latitude double precision,
  start_longitude double precision,
  start_source text,
  routing_source text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint route_days_start_pair check ((start_latitude is null) = (start_longitude is null)),
  constraint route_days_start_range check (
    start_latitude is null
    or (start_latitude between -90 and 90 and start_longitude between -180 and 180)
  ),
  constraint route_days_start_source_check check (
    start_source is null or start_source in ('gps', 'last_known', 'default')
  ),
  constraint route_days_routing_source_check check (
    routing_source is null or routing_source in ('osrm', 'straight_line')
  )
);

create trigger route_days_set_updated_at
  before update on public.route_days
  for each row execute function public.set_updated_at();

alter table public.route_days enable row level security;

create policy "Prijavljeni vide dane rute"
  on public.route_days for select to authenticated
  using ((select auth.uid()) is not null);

create policy "Prijavljeni dodaju dane rute"
  on public.route_days for insert to authenticated
  with check ((select auth.uid()) is not null);

create policy "Prijavljeni menjaju dane rute"
  on public.route_days for update to authenticated
  using ((select auth.uid()) is not null)
  with check ((select auth.uid()) is not null);

revoke all on table public.route_days from anon;
revoke truncate, references, trigger, maintain on table public.route_days from authenticated;
grant select, insert, update on table public.route_days to authenticated;
grant select, insert, update, delete on table public.route_days to service_role;

-- ---------------------------------------------------------------------------
-- belgrade_today: današnji datum u Beogradu (letnje i zimsko vreme su uračunati)
-- ---------------------------------------------------------------------------

create function public.belgrade_today()
returns date
language sql
stable
security invoker
set search_path = ''
as $$
  select (now() at time zone 'Europe/Belgrade')::date
$$;

revoke execute on function public.belgrade_today() from public, anon;
grant execute on function public.belgrade_today() to authenticated;

-- ---------------------------------------------------------------------------
-- prepare_today: generisanje, prenos i spajanje odvoza za danas
-- ---------------------------------------------------------------------------
-- Bezbedna za ponovno pokretanje. Poziva je pg_cron svakog sata, a aplikacija
-- pri otvaranju dana i posle čuvanja klijenta.

create function public.prepare_today()
returns jsonb
language plpgsql
security invoker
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
  --    Napomene spojenih odvoza se dopisuju na odvoz koji ostaje.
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
    set notes = concat_ws(E'\n', nullif(btrim(k.notes), ''), n.extra)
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

revoke execute on function public.prepare_today() from public, anon;
grant execute on function public.prepare_today() to authenticated;

-- ---------------------------------------------------------------------------
-- set_route_order: ručni redosled današnjih odvoza na čekanju
-- ---------------------------------------------------------------------------
-- Numeriše ih 1..n: prvo redom iz p_ids (duplikati i nepoznati id-jevi se ignorišu),
-- pa ostali po dosadašnjem redu.

create function public.set_route_order(p_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_today date := public.belgrade_today();
begin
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

revoke execute on function public.set_route_order(uuid[]) from public, anon;
grant execute on function public.set_route_order(uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- save_optimized_route: redosled iz optimizacije i početna tačka
-- ---------------------------------------------------------------------------
-- Automatska optimizacija (p_auto) nikad ne pregazi ručni redosled: ako ordered_at
-- već postoji, vraća false. Važi i kad prevlačenje stigne dok se ruta još računa,
-- jer obe funkcije prvo zaključavaju isti red u route_days.

create function public.save_optimized_route(
  p_ids uuid[],
  p_start_lat double precision,
  p_start_lng double precision,
  p_start_source text,
  p_routing_source text,
  p_auto boolean default false
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_today date := public.belgrade_today();
  v_ordered_at timestamptz;
begin
  if p_start_source is null or p_start_source not in ('gps', 'last_known', 'default') then
    raise exception 'Neispravan izvor početne tačke.' using errcode = '22023';
  end if;
  if p_routing_source is null or p_routing_source not in ('osrm', 'straight_line') then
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

revoke execute on function public.save_optimized_route(uuid[], double precision, double precision, text, text, boolean) from public, anon;
grant execute on function public.save_optimized_route(uuid[], double precision, double precision, text, text, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- set_pickup_status: status odvoza, samo istog dana
-- ---------------------------------------------------------------------------
-- Greške: DK010 odvoz nije današnji, DK011 traži se 'merged', DK012 odvoz je spojen,
-- DK013 vraćanje na čekanje za arhiviranog klijenta, DK014 preskočeno bez razloga
-- (ili „Drugo“ bez napomene), P0002 odvoz ne postoji.
-- route_position se ne dira, pa se „Vrati na čekanje“ vraća na staro mesto.

create function public.set_pickup_status(
  p_id uuid,
  p_status public.pickup_status,
  p_skip_reason public.skip_reason default null,
  p_skip_note text default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_pickup record;
  v_note text := nullif(btrim(p_skip_note), '');
begin
  if p_status is null then
    raise exception 'Status je obavezan.' using errcode = '22023';
  end if;
  if p_status = 'merged' then
    raise exception 'Status „Spojeno“ se ne bira ručno.' using errcode = 'DK011';
  end if;

  select p.id, p.status, p.scheduled_date, p.client_id
  into v_pickup
  from public.pickups p
  where p.id = p_id
  for update;

  if not found then
    raise exception 'Odvoz ne postoji.' using errcode = 'P0002';
  end if;
  if v_pickup.status = 'merged' then
    raise exception 'Odvoz je spojen sa drugim odvozom.' using errcode = 'DK012';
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
    if exists (
      select 1 from public.clients c
      where c.id = v_pickup.client_id and c.archived_at is not null
    ) then
      raise exception 'Klijent je arhiviran.' using errcode = 'DK013';
    end if;

    update public.pickups
    set status = 'pending',
        completed_at = null,
        completed_by = null,
        skip_reason = null,
        skip_note = null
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
        skip_note = case when p_status = 'skipped' then v_note end
    where id = p_id;
  end if;
end;
$$;

revoke execute on function public.set_pickup_status(uuid, public.pickup_status, public.skip_reason, text) from public, anon;
grant execute on function public.set_pickup_status(uuid, public.pickup_status, public.skip_reason, text) to authenticated;

-- ---------------------------------------------------------------------------
-- schedule_one_off: jednokratni odvoz
-- ---------------------------------------------------------------------------
-- Greške: DK020 datum van opsega (od danas do godinu dana unapred), DK021 klijent je
-- arhiviran ili ne postoji, DK001 tip usluge je sakriven ili ne postoji,
-- DK022 već postoji isti odvoz na čekanju (isti klijent, tip i datum).

create function public.schedule_one_off(
  p_client_id uuid,
  p_date date,
  p_service_type_id uuid,
  p_notes text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_today date := public.belgrade_today();
  v_notes text := nullif(btrim(p_notes), '');
  v_id uuid;
begin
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

revoke execute on function public.schedule_one_off(uuid, date, uuid, text) from public, anon;
grant execute on function public.schedule_one_off(uuid, date, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- cancel_one_off: otkazivanje jednokratnog odvoza na čekanju (od danas nadalje)
-- ---------------------------------------------------------------------------
-- Greške: P0002 odvoz ne postoji, DK023 odvoz ne može da se otkaže.

create function public.cancel_one_off(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_pickup record;
begin
  select p.source, p.status, p.scheduled_date
  into v_pickup
  from public.pickups p
  where p.id = p_id
  for update;

  if not found then
    raise exception 'Odvoz ne postoji.' using errcode = 'P0002';
  end if;
  if v_pickup.source <> 'one_off'
     or v_pickup.status <> 'pending'
     or v_pickup.scheduled_date < public.belgrade_today() then
    raise exception 'Ovaj odvoz ne može da se otkaže.' using errcode = 'DK023';
  end if;

  update public.pickups
  set status = 'cancelled',
      completed_at = now(),
      completed_by = auth.uid()
  where id = p_id;
end;
$$;

revoke execute on function public.cancel_one_off(uuid) from public, anon;
grant execute on function public.cancel_one_off(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- archive_client: arhiviranje i otkazivanje svih odvoza na čekanju, zajedno
-- ---------------------------------------------------------------------------
-- Vraća broj otkazanih odvoza. Vraćanje iz arhive ostaje običan update i ne vraća
-- otkazane odvoze. Greška P0002: klijent ne postoji.

create function public.archive_client(p_id uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_cancelled integer := 0;
begin
  -- Isti ključ kao prepare_today: prenos i otkazivanje se ne prepliću.
  perform pg_advisory_xact_lock(7351001);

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
      completed_at = now(),
      completed_by = auth.uid(),
      route_position = null
  where client_id = p_id
    and status = 'pending';
  get diagnostics v_cancelled = row_count;

  return v_cancelled;
end;
$$;

revoke execute on function public.archive_client(uuid) from public, anon;
grant execute on function public.archive_client(uuid) to authenticated;
