-- Ispravke posle review-a faze 2.
--
-- 1. Razlog otkazivanja (cancel_reason): „Otkazao klijent“, otkazan jednokratni termin
--    i arhiviran klijent više nisu isto u istoriji.
-- 2. set_pickup_status: za arhiviranog klijenta status se uopšte ne menja (DK013).
-- 3. cancel_one_off: odvozi spojeni u otkazani jednokratni odvoz se vraćaju na čekanje
--    (najstariji preuzima njegovo mesto u ruti), umesto da nestanu sa njim.
-- 4. archive_client i cancel_one_off zaključavaju ključ i dan rute pre odvoza, istim
--    redom kao prepare_today i set_route_order, pa nema deadlock-a.
--
-- Funkcije se menjaju sa create or replace i istim potpisom, pa njihova prava
-- (revoke od public i anon, grant za authenticated) ostaju kakva su bila.

-- ---------------------------------------------------------------------------
-- 1. cancel_reason
-- ---------------------------------------------------------------------------

create type public.cancel_reason as enum ('client', 'one_off', 'archived');

alter table public.pickups add column cancel_reason public.cancel_reason;

-- Postojeći otkazani odvozi (procena): archive_client upisuje isto vreme u klijenta i
-- u odvoz; jednokratni otkazan pre svog dana je otkazan termin; ostalo je klijent.
update public.pickups p
set cancel_reason = (
  case
    when exists (
      select 1
      from public.clients c
      where c.id = p.client_id
        and c.archived_at is not null
        and c.archived_at = p.completed_at
    ) then 'archived'
    when p.source = 'one_off'
      and (p.completed_at at time zone 'Europe/Belgrade')::date < p.scheduled_date then 'one_off'
    else 'client'
  end
)::public.cancel_reason
where p.status = 'cancelled';

alter table public.pickups
  add constraint pickups_cancel_reason_check check ((status = 'cancelled') = (cancel_reason is not null));

-- ---------------------------------------------------------------------------
-- 2. set_pickup_status
-- ---------------------------------------------------------------------------
-- Greške: DK010 odvoz nije današnji, DK011 traži se 'merged', DK012 odvoz je spojen,
-- DK013 klijent je arhiviran (nijedna promena), DK014 preskočeno bez razloga
-- (ili „Drugo“ bez napomene), P0002 odvoz ne postoji.
-- route_position se ne dira, pa se „Vrati na čekanje“ vraća na staro mesto.

create or replace function public.set_pickup_status(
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
-- 3. cancel_one_off
-- ---------------------------------------------------------------------------
-- Greške: P0002 odvoz ne postoji, DK023 odvoz ne može da se otkaže.

create or replace function public.cancel_one_off(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_today date := public.belgrade_today();
  v_pickup record;
  v_heir uuid;
begin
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
    -- Napomene ostalih spojenih prelaze na naslednika (otkazani ih više ne nosi).
    update public.pickups h
    set notes = concat_ws(E'\n', nullif(btrim(h.notes), ''), n.extra)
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
-- 4. archive_client
-- ---------------------------------------------------------------------------
-- Vraća broj otkazanih odvoza. Vraćanje iz arhive ostaje običan update i ne vraća
-- otkazane odvoze. Greška P0002: klijent ne postoji.

create or replace function public.archive_client(p_id uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_today date := public.belgrade_today();
  v_cancelled integer := 0;
begin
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
