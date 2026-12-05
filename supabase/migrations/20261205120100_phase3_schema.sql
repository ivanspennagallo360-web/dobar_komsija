-- Faza 3, migracija B: odsustva, push pretplate, pravilo dana za statuse, termini,
-- Kalendar, Istorija i podsetnici.
--
-- Pravila iz faza 1 i 2 važe i ovde:
-- - set search_path = '' i puni nazivi objekata
-- - revoke execute … from public, anon; grant execute … to authenticated
-- - nova tabela dobija eksplicitne GRANT-ove
-- - funkcije koje pišu su security definer i same proveravaju prijavu (42501);
--   funkcije koje samo čitaju su stable security invoker, pa važi RLS
-- - redosled zaključavanja: advisory lock 7351001, pa red u route_days za danas, pa odvozi
--
-- Nove greške: DK015 izmena starija od 2 dana, DK016 na serveru je novija izmena,
-- DK024 usluga ne može da se pomeri, DK030–DK033 termini, DK040–DK042 odsustva.

-- ---------------------------------------------------------------------------
-- 1. client_absences: klijent je odsutan od–do (oba dana uključena)
-- ---------------------------------------------------------------------------

create table public.client_absences (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  start_date date not null,
  end_date date not null,
  note text,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint client_absences_period_check check (
    end_date >= start_date and end_date - start_date <= 365
  ),
  constraint client_absences_note_length check (char_length(note) <= 500)
);

create index client_absences_client_end_idx on public.client_absences (client_id, end_date);
create index client_absences_created_by_idx on public.client_absences (created_by);

create trigger client_absences_set_updated_at
  before update on public.client_absences
  for each row execute function public.set_updated_at();

alter table public.client_absences enable row level security;

create policy "Prijavljeni vide odsustva"
  on public.client_absences for select to authenticated
  using ((select auth.uid()) is not null);

-- Upis ide samo preko add_client_absence i end_client_absence.
revoke all on table public.client_absences from anon, authenticated;
grant select on table public.client_absences to authenticated;
grant select, insert, update, delete on table public.client_absences to service_role;

-- ---------------------------------------------------------------------------
-- 2. push_subscriptions: pretplate pregledača na obaveštenja
-- ---------------------------------------------------------------------------

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 2000),
  p256dh text not null check (char_length(p256dh) between 1 and 200),
  auth text not null check (char_length(auth) between 1 and 100),
  user_agent text check (char_length(user_agent) <= 500),
  created_at timestamptz not null default now(),
  last_success_at timestamptz
);

create index push_subscriptions_user_id_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

create policy "Korisnik vidi svoje pretplate"
  on public.push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Korisnik briše svoje pretplate"
  on public.push_subscriptions for delete to authenticated
  using (user_id = (select auth.uid()));

-- Dodavanje i izmena idu preko save_push_subscription: ista adresa pregledača posle
-- prijave drugog korisnika prelazi na njega, a to RLS za upsert ne dozvoljava.
revoke all on table public.push_subscriptions from anon, authenticated;
grant select, delete on table public.push_subscriptions to authenticated;
grant select, insert, update, delete on table public.push_subscriptions to service_role;

-- ---------------------------------------------------------------------------
-- 3. pickups: podsetnik i vreme poslednje promene statusa
-- ---------------------------------------------------------------------------
-- reminded_at: kad je poslat podsetnik za jednokratnu uslugu (null = nije).
-- status_changed_at: vreme poslednje promene statusa koju je napravio korisnik
-- (oznaka, otkazivanje, odsustvo). Spajanje i prenos ga ne menjaju. Služi za DK016:
-- izmena napravljena bez interneta pre ovog vremena se ne primenjuje.

alter table public.pickups
  add column reminded_at timestamptz,
  add column status_changed_at timestamptz;

update public.pickups
set status_changed_at = completed_at
where completed_at is not null;

-- ---------------------------------------------------------------------------
-- 4. schedule_occurrences: termini po rasporedu za period
-- ---------------------------------------------------------------------------
-- Isto pravilo koristi prepare_today (stvarni odvozi) i Kalendar (budući dani).
-- Period je najviše 400 dana.

create function public.schedule_occurrences(p_from date, p_to date)
returns table (schedule_id uuid, client_id uuid, service_type_id uuid, day date)
language sql
stable
security invoker
set search_path = ''
as $$
  select s.id, s.client_id, s.service_type_id, d.day
  from (
    select p_from + i as day
    from generate_series(0, least(p_to - p_from, 400)) as i
  ) as d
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
    and not exists (
      select 1
      from public.client_absences a
      where a.client_id = s.client_id
        and d.day between a.start_date and a.end_date
    )
$$;

revoke execute on function public.schedule_occurrences(date, date) from public, anon;
grant execute on function public.schedule_occurrences(date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. release_merged: odvozi spojeni u odvoz koji odlazi ostaju na danu
-- ---------------------------------------------------------------------------
-- Najstariji spojeni postaje naslednik: vraća se na čekanje, na dan p_day i na mesto
-- p_position, a ostali se spajaju u njega. Prednost je ista kao u prepare_today.
-- p_merged_on: samo odvozi spojeni tog dana (null = svi). Interna funkcija, bez prava
-- za aplikaciju; zovu je samo security definer funkcije ispod.

create function public.release_merged(
  p_id uuid,
  p_day date,
  p_position smallint,
  p_merged_on date default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_heir uuid;
begin
  select m.id
  into v_heir
  from public.pickups m
  where m.merged_into_id = p_id
    and (p_merged_on is null or m.scheduled_date = p_merged_on)
  order by m.planned_date, (m.source = 'one_off') desc, m.created_at, m.id
  limit 1
  for update;

  if v_heir is null then
    return null;
  end if;

  -- Napomene ostalih spojenih prelaze na naslednika (najviše 1000 znakova).
  update public.pickups h
  set notes = left(concat_ws(E'\n', nullif(btrim(h.notes), ''), n.extra), 1000)
  from (
    select string_agg(nullif(btrim(m.notes), ''), E'\n' order by m.planned_date, m.created_at, m.id) as extra
    from public.pickups m
    where m.merged_into_id = p_id
      and (p_merged_on is null or m.scheduled_date = p_merged_on)
      and m.id <> v_heir
  ) as n
  where h.id = v_heir
    and n.extra is not null;

  update public.pickups
  set status = 'pending',
      merged_into_id = null,
      scheduled_date = p_day,
      route_position = p_position
  where id = v_heir;

  update public.pickups
  set merged_into_id = v_heir
  where merged_into_id = p_id
    and (p_merged_on is null or scheduled_date = p_merged_on);

  return v_heir;
end;
$$;

revoke execute on function public.release_merged(uuid, date, smallint, date) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. prepare_today: generisanje preko schedule_occurrences i otkazivanje zbog odsustva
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
  v_absent integer := 0;
  v_merged integer := 0;
begin
  -- Cron i aplikacija ne pripremaju dan u isto vreme.
  perform pg_advisory_xact_lock(7351001);

  insert into public.route_days (day) values (v_today) on conflict (day) do nothing;
  perform 1 from public.route_days rd where rd.day = v_today for update;

  -- Od dana posle poslednjeg pripremljenog (ili danas), ali najviše 14 dana unazad.
  select max(rd.day) into v_last from public.route_days rd where rd.prepared_at is not null;
  v_from := greatest(least(coalesce(v_last + 1, v_today), v_today), v_today - 13);

  -- 1. Generisanje iz rasporeda (bez dana odsustva). Propušteni dani dobijaju
  --    scheduled_date = danas.
  insert into public.pickups (
    client_id, service_type_id, source, schedule_id, planned_date, scheduled_date
  )
  select o.client_id, o.service_type_id, 'recurring', o.schedule_id, o.day, v_today
  from public.schedule_occurrences(v_from, v_today) as o
  -- Isti planirani odvoz već postoji (raspored obrisan pa vraćen, ili otkazan termin).
  where not exists (
    select 1
    from public.pickups p
    where p.client_id = o.client_id
      and p.service_type_id = o.service_type_id
      and p.planned_date = o.day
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

  -- 3. Odsustvo: redovni odvozi na čekanju klijenata koji su danas odsutni se otkazuju
  --    (to su oni koji kasne; današnji se zbog odsustva ni ne prave). Jednokratni ostaju.
  update public.pickups p
  set status = 'cancelled',
      cancel_reason = 'absence',
      completed_at = now(),
      completed_by = null,
      route_position = null
  where p.scheduled_date = v_today
    and p.status = 'pending'
    and p.source = 'recurring'
    and exists (
      select 1
      from public.client_absences a
      where a.client_id = p.client_id
        and v_today between a.start_date and a.end_date
    );
  get diagnostics v_absent = row_count;

  --    Jednokratni spojeni danas u odvoz otkazan zbog odsustva vraćaju se na čekanje;
  --    korak 4 ih spaja međusobno ako ih je više istog tipa.
  update public.pickups o
  set status = 'pending',
      merged_into_id = null,
      route_position = null
  from public.pickups k
  where o.merged_into_id = k.id
    and o.status = 'merged'
    and o.source = 'one_off'
    and o.scheduled_date = v_today
    and k.status = 'cancelled'
    and k.cancel_reason = 'absence';

  -- 4. Spajanje: po klijentu i tipu usluge ostaje jedan odvoz na čekanju.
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
    'absent', v_absent,
    'merged', v_merged
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. apply_pickup_status: status sa vremenom kad je izmena napravljena
-- ---------------------------------------------------------------------------
-- Izmena napravljena bez interneta stiže kasnije, sa vremenom p_marked_at (vreme iz
-- budućnosti se svodi na sada). Dan izmene je dan tog vremena u Beogradu.
-- - Dan izmene = dan odvoza: izmena se primenjuje.
-- - Izmena od juče za odvoz koji je u međuvremenu prenet na danas: odvoz se vraća na
--   juče, sa stvarnim vremenom. Odvozi spojeni u njega danas ostaju danas (naslednik).
-- - Izmena od juče za odvoz koji je danas spojen u drugi: odvaja se i vraća na juče,
--   a glavni odvoz ostaje na čekanju.
-- - Spojen odvoz istog dana: izmena ide na odvoz u koji je spojen.
-- - „Vrati na čekanje“ za odvoz iz prošlosti: odvoz prelazi na danas, na kraj rute.
-- Greške: 42501 nema prijave, P0002 ne postoji, DK010 nije odvoz tog dana, DK011 traži
-- se 'merged', DK012 spojen, DK013 klijent arhiviran, DK014 preskočeno bez razloga,
-- DK015 izmena starija od 2 dana, DK016 na serveru je novija izmena istog odvoza.

create function public.apply_pickup_status(
  p_id uuid,
  p_status public.pickup_status,
  p_skip_reason public.skip_reason default null,
  p_skip_note text default null,
  p_marked_at timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := public.belgrade_today();
  v_marked timestamptz := least(coalesce(p_marked_at, now()), now());
  v_mark_day date := (least(coalesce(p_marked_at, now()), now()) at time zone 'Europe/Belgrade')::date;
  v_note text := nullif(btrim(p_skip_note), '');
  v_id uuid := p_id;
  v_hops integer := 0;
  v_pickup record;
  v_day date;
  v_to_today boolean;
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
  if p_status = 'skipped'
     and (p_skip_reason is null or (p_skip_reason = 'other' and v_note is null)) then
    raise exception 'Preskočen odvoz traži razlog.' using errcode = 'DK014';
  end if;
  if v_mark_day < v_today - 1 then
    raise exception 'Izmena je starija od 2 dana.' using errcode = 'DK015';
  end if;

  perform pg_advisory_xact_lock(7351001);
  insert into public.route_days (day) values (v_today) on conflict (day) do nothing;
  perform 1 from public.route_days rd where rd.day = v_today for update;

  -- Posle ponoći, pre prvog cron-a: jučerašnji odvozi na čekanju prvo prelaze na danas.
  if not exists (
    select 1 from public.route_days rd where rd.day = v_today and rd.prepared_at is not null
  ) then
    perform public.prepare_today();
  end if;

  loop
    select p.id, p.status, p.source, p.scheduled_date, p.planned_date, p.route_position,
           p.merged_into_id, p.status_changed_at, c.archived_at
    into v_pickup
    from public.pickups p
    join public.clients c on c.id = p.client_id
    where p.id = v_id
    for update of p;

    if not found then
      raise exception 'Odvoz ne postoji.' using errcode = 'P0002';
    end if;
    if v_pickup.archived_at is not null then
      raise exception 'Klijent je arhiviran; status njegovog odvoza se ne menja.' using errcode = 'DK013';
    end if;

    -- Spojen tog dana: izmena važi za odvoz u koji je spojen.
    exit when v_pickup.status <> 'merged' or v_pickup.scheduled_date <> v_mark_day;
    v_hops := v_hops + 1;
    if v_hops > 10 then
      raise exception 'Odvoz je spojen sa drugim odvozom.' using errcode = 'DK012';
    end if;
    v_id := v_pickup.merged_into_id;
  end loop;

  -- Isti status (npr. dvostruki dodir ili „Odvezeno“ pa „Poništi“ pa „Odvezeno“):
  -- ne menja se ni vreme završetka.
  if p_status = 'pending' and v_pickup.status in ('pending', 'merged') then
    return;
  end if;
  if p_status = v_pickup.status and p_status <> 'skipped' then
    return;
  end if;

  if v_pickup.status_changed_at is not null and v_pickup.status_changed_at > v_marked then
    raise exception 'Na serveru je novija izmena ovog odvoza.' using errcode = 'DK016';
  end if;

  if v_pickup.status = 'merged' then
    -- Spojen danas, izmena od juče: odvaja se od glavnog i vraća na juče.
    if v_pickup.scheduled_date = v_today
       and v_mark_day = v_today - 1
       and v_pickup.planned_date <= v_mark_day then
      v_day := v_mark_day;
    else
      raise exception 'Odvoz je spojen sa drugim odvozom.' using errcode = 'DK012';
    end if;
  elsif v_pickup.scheduled_date = v_mark_day then
    v_day := v_mark_day;
  elsif v_pickup.scheduled_date = v_today
        and v_mark_day = v_today - 1
        and v_pickup.status = 'pending'
        and v_pickup.planned_date <= v_mark_day then
    -- Prenet sa juče: vraća se na juče. Odvozi spojeni u njega danas ostaju danas.
    perform public.release_merged(v_id, v_today, v_pickup.route_position, v_today);
    v_day := v_mark_day;
  else
    raise exception 'Status može da se menja samo za odvoze tog dana.' using errcode = 'DK010';
  end if;

  v_to_today := p_status = 'pending' and v_day < v_today;

  update public.pickups
  set status = p_status,
      merged_into_id = null,
      scheduled_date = case when v_to_today then v_today else v_day end,
      route_position = case
        when v_to_today or v_day <> v_pickup.scheduled_date then null
        else route_position
      end,
      completed_at = case when p_status = 'pending' then null else v_marked end,
      completed_by = case when p_status = 'pending' then null else auth.uid() end,
      skip_reason = case when p_status = 'skipped' then p_skip_reason end,
      skip_note = case when p_status = 'skipped' then v_note end,
      cancel_reason = case when p_status = 'cancelled' then 'client'::public.cancel_reason end,
      status_changed_at = v_marked
  where id = v_id;

  -- Vraćen na danas: spaja se sa istim odvozom na čekanju, ako postoji.
  if v_to_today then
    perform public.prepare_today();
  end if;
end;
$$;

revoke execute on function public.apply_pickup_status(uuid, public.pickup_status, public.skip_reason, text, timestamptz) from public, anon;
grant execute on function public.apply_pickup_status(uuid, public.pickup_status, public.skip_reason, text, timestamptz) to authenticated;

-- set_pickup_status ostaje (isti potpis i prava), kao izmena napravljena sada.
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
begin
  perform public.apply_pickup_status(p_id, p_status, p_skip_reason, p_skip_note, now());
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. cancel_one_off i archive_client: release_merged i status_changed_at
-- ---------------------------------------------------------------------------

create or replace function public.cancel_one_off(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := public.belgrade_today();
  v_pickup record;
begin
  if auth.uid() is null then
    raise exception 'Prijava je obavezna.' using errcode = '42501';
  end if;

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

  -- Odvozi spojeni u ovaj ne nestaju sa njim: najstariji preuzima njegovo mesto.
  perform public.release_merged(p_id, v_pickup.scheduled_date, v_pickup.route_position);

  update public.pickups
  set status = 'cancelled',
      cancel_reason = 'one_off',
      completed_at = now(),
      completed_by = auth.uid(),
      route_position = null,
      status_changed_at = now()
  where id = p_id;
end;
$$;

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
      route_position = null,
      status_changed_at = now()
  where client_id = p_id
    and status = 'pending';
  get diagnostics v_cancelled = row_count;

  return v_cancelled;
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. Budući redovni termini: otkazivanje i vraćanje
-- ---------------------------------------------------------------------------
-- Otkazan termin je red u pickups (cancelled / client) za taj planirani datum, pa ga
-- prepare_today ne pravi. „Vrati termin“ briše taj red: termin se opet računa iz
-- rasporeda, kao da nije ni bio otkazan.

create function public.cancel_occurrence(p_schedule_id uuid, p_day date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := public.belgrade_today();
  v_occurrence record;
  v_existing record;
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Prijava je obavezna.' using errcode = '42501';
  end if;
  if p_day is null or p_day <= v_today or p_day > (v_today + interval '1 year')::date then
    raise exception 'Termin mora biti od sutra do godinu dana unapred.' using errcode = 'DK030';
  end if;

  perform pg_advisory_xact_lock(7351001);
  insert into public.route_days (day) values (v_today) on conflict (day) do nothing;
  perform 1 from public.route_days rd where rd.day = v_today for update;

  select o.schedule_id, o.client_id, o.service_type_id
  into v_occurrence
  from public.schedule_occurrences(p_day, p_day) as o
  where o.schedule_id = p_schedule_id;

  if not found then
    raise exception 'Tog dana nema termina po rasporedu.' using errcode = 'DK031';
  end if;

  select p.id, p.status
  into v_existing
  from public.pickups p
  where p.client_id = v_occurrence.client_id
    and p.service_type_id = v_occurrence.service_type_id
    and p.planned_date = p_day
    and p.source = 'recurring'
  for update;

  if found then
    if v_existing.status = 'cancelled' then
      raise exception 'Termin je već otkazan.' using errcode = 'DK032';
    end if;
    raise exception 'Termin za taj dan već ima odvoz.' using errcode = 'DK031';
  end if;

  insert into public.pickups (
    client_id, service_type_id, source, schedule_id, planned_date, scheduled_date,
    status, cancel_reason, completed_at, completed_by, status_changed_at
  )
  values (
    v_occurrence.client_id, v_occurrence.service_type_id, 'recurring', p_schedule_id, p_day, p_day,
    'cancelled', 'client', now(), auth.uid(), now()
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function public.cancel_occurrence(uuid, date) from public, anon;
grant execute on function public.cancel_occurrence(uuid, date) to authenticated;

create function public.restore_occurrence(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := public.belgrade_today();
  v_pickup record;
begin
  if auth.uid() is null then
    raise exception 'Prijava je obavezna.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(7351001);
  insert into public.route_days (day) values (v_today) on conflict (day) do nothing;
  perform 1 from public.route_days rd where rd.day = v_today for update;

  select p.source, p.status, p.cancel_reason, p.scheduled_date
  into v_pickup
  from public.pickups p
  where p.id = p_id
  for update;

  if not found then
    raise exception 'Odvoz ne postoji.' using errcode = 'P0002';
  end if;
  if v_pickup.source <> 'recurring'
     or v_pickup.status <> 'cancelled'
     or v_pickup.cancel_reason <> 'client'
     or v_pickup.scheduled_date <= v_today
     or exists (select 1 from public.pickups m where m.merged_into_id = p_id) then
    raise exception 'Ovaj termin ne može da se vrati.' using errcode = 'DK033';
  end if;

  delete from public.pickups where id = p_id;
end;
$$;

revoke execute on function public.restore_occurrence(uuid) from public, anon;
grant execute on function public.restore_occurrence(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 10. Jednokratne usluge: novi datum i zakazivanje za novog klijenta
-- ---------------------------------------------------------------------------
-- Greške: DK020 datum van opsega, DK021 klijent arhiviran, DK022 isti odvoz na čekanju
-- već postoji tog dana, DK024 usluga ne može da se pomeri, P0002 ne postoji.

create function public.reschedule_one_off(p_id uuid, p_date date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := public.belgrade_today();
  v_pickup record;
begin
  if auth.uid() is null then
    raise exception 'Prijava je obavezna.' using errcode = '42501';
  end if;
  if p_date is null or p_date < v_today or p_date > (v_today + interval '1 year')::date then
    raise exception 'Datum mora biti od danas do godinu dana unapred.' using errcode = 'DK020';
  end if;

  perform pg_advisory_xact_lock(7351001);
  insert into public.route_days (day) values (v_today) on conflict (day) do nothing;
  perform 1 from public.route_days rd where rd.day = v_today for update;

  select p.client_id, p.service_type_id, p.source, p.status, p.scheduled_date,
         p.route_position, c.archived_at
  into v_pickup
  from public.pickups p
  join public.clients c on c.id = p.client_id
  where p.id = p_id
  for update of p;

  if not found then
    raise exception 'Odvoz ne postoji.' using errcode = 'P0002';
  end if;
  if v_pickup.archived_at is not null then
    raise exception 'Klijent je arhiviran ili ne postoji.' using errcode = 'DK021';
  end if;
  if v_pickup.source <> 'one_off'
     or v_pickup.status <> 'pending'
     or v_pickup.scheduled_date < v_today then
    raise exception 'Ova usluga ne može da se pomeri.' using errcode = 'DK024';
  end if;
  if v_pickup.scheduled_date = p_date then
    return;
  end if;

  if exists (
    select 1 from public.pickups p
    where p.client_id = v_pickup.client_id
      and p.service_type_id = v_pickup.service_type_id
      and p.scheduled_date = p_date
      and p.status = 'pending'
      and p.id <> p_id
  ) then
    raise exception 'Već postoji isti odvoz na čekanju.' using errcode = 'DK022';
  end if;

  -- Odvozi spojeni u nju danas ostaju danas.
  if v_pickup.scheduled_date = v_today then
    perform public.release_merged(p_id, v_today, v_pickup.route_position);
  end if;

  update public.pickups
  set planned_date = p_date,
      scheduled_date = p_date,
      route_position = null,
      reminded_at = null
  where id = p_id;
end;
$$;

revoke execute on function public.reschedule_one_off(uuid, date) from public, anon;
grant execute on function public.reschedule_one_off(uuid, date) to authenticated;

-- Novi klijent i usluga u jednoj transakciji: ako zakazivanje padne, klijent se ne pravi.
create function public.schedule_one_off_new_client(
  p_client jsonb,
  p_date date,
  p_service_type_id uuid,
  p_notes text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_client_id uuid;
  v_pickup_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Prijava je obavezna.' using errcode = '42501';
  end if;

  v_client_id := public.save_client(p_client - 'id', null);
  v_pickup_id := public.schedule_one_off(v_client_id, p_date, p_service_type_id, p_notes);

  return jsonb_build_object('client_id', v_client_id, 'pickup_id', v_pickup_id);
end;
$$;

revoke execute on function public.schedule_one_off_new_client(jsonb, date, uuid, text) from public, anon;
grant execute on function public.schedule_one_off_new_client(jsonb, date, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 11. Odsustvo klijenta
-- ---------------------------------------------------------------------------
-- add_client_absence: od danas, najviše godinu dana unapred i najduže 366 dana, bez
-- preklapanja. Redovni odvozi na čekanju u periodu se otkazuju (absence), jednokratni
-- ostaju. Greške: DK021 arhiviran, DK040 preklapanje, DK041 neispravan period.

create function public.add_client_absence(
  p_client_id uuid,
  p_start date,
  p_end date,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := public.belgrade_today();
  v_note text := nullif(btrim(p_note), '');
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Prijava je obavezna.' using errcode = '42501';
  end if;
  if p_start is null or p_end is null
     or p_start < v_today
     or p_start > (v_today + interval '1 year')::date
     or p_end < p_start
     or p_end - p_start > 365 then
    raise exception 'Neispravan period odsustva.' using errcode = 'DK041';
  end if;

  perform pg_advisory_xact_lock(7351001);
  insert into public.route_days (day) values (v_today) on conflict (day) do nothing;
  perform 1 from public.route_days rd where rd.day = v_today for update;

  if not exists (
    select 1 from public.clients c
    where c.id = p_client_id and c.archived_at is null
  ) then
    raise exception 'Klijent je arhiviran ili ne postoji.' using errcode = 'DK021';
  end if;

  if exists (
    select 1 from public.client_absences a
    where a.client_id = p_client_id
      and a.start_date <= p_end
      and a.end_date >= p_start
  ) then
    raise exception 'Odsustvo se preklapa sa postojećim.' using errcode = 'DK040';
  end if;

  insert into public.client_absences (client_id, start_date, end_date, note, created_by)
  values (p_client_id, p_start, p_end, v_note, auth.uid())
  returning id into v_id;

  update public.pickups
  set status = 'cancelled',
      cancel_reason = 'absence',
      completed_at = now(),
      completed_by = auth.uid(),
      route_position = null,
      status_changed_at = now()
  where client_id = p_client_id
    and status = 'pending'
    and source = 'recurring'
    and scheduled_date between p_start and p_end;

  -- Jednokratni spojeni u otkazane se vraćaju, a ruta se sređuje.
  perform public.prepare_today();

  return v_id;
end;
$$;

revoke execute on function public.add_client_absence(uuid, date, date, text) from public, anon;
grant execute on function public.add_client_absence(uuid, date, date, text) to authenticated;

-- end_client_absence: odsustvo koje nije počelo (ili počinje danas) se briše; ono koje
-- traje završava se juče. Današnji odvozi otkazani zbog odsustva vraćaju se na čekanje,
-- a prepare_today pravi današnji termin po rasporedu. Greške: P0002, DK042 već završeno.

create function public.end_client_absence(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := public.belgrade_today();
  v_absence record;
begin
  if auth.uid() is null then
    raise exception 'Prijava je obavezna.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(7351001);
  insert into public.route_days (day) values (v_today) on conflict (day) do nothing;
  perform 1 from public.route_days rd where rd.day = v_today for update;

  select a.client_id, a.start_date, a.end_date
  into v_absence
  from public.client_absences a
  where a.id = p_id
  for update;

  if not found then
    raise exception 'Odsustvo ne postoji.' using errcode = 'P0002';
  end if;
  if v_absence.end_date < v_today then
    raise exception 'Odsustvo je već završeno.' using errcode = 'DK042';
  end if;

  if v_absence.start_date >= v_today then
    delete from public.client_absences where id = p_id;
  else
    update public.client_absences set end_date = v_today - 1 where id = p_id;
  end if;

  update public.pickups
  set status = 'pending',
      cancel_reason = null,
      completed_at = null,
      completed_by = null,
      status_changed_at = now()
  where client_id = v_absence.client_id
    and status = 'cancelled'
    and cancel_reason = 'absence'
    and scheduled_date = v_today;

  perform public.prepare_today();
end;
$$;

revoke execute on function public.end_client_absence(uuid) from public, anon;
grant execute on function public.end_client_absence(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 12. Kalendar
-- ---------------------------------------------------------------------------
-- Stvarni odvozi (bez spojenih, bez otkazivanja zbog arhive i otkazanih jednokratnih)
-- plus, za dane posle danas, termini po rasporedu koji još nemaju red.

create function public.calendar_month(p_month date)
returns table (
  day date,
  clients integer,
  done integer,
  skipped integer,
  cancelled integer,
  pending integer,
  one_offs integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  with bounds as (
    select
      date_trunc('month', p_month::timestamp)::date as first_day,
      (date_trunc('month', p_month::timestamp) + interval '1 month - 1 day')::date as last_day,
      public.belgrade_today() as today
  ),
  items as (
    select p.scheduled_date as day, p.client_id, p.status::text as status, p.source
    from bounds b
    join public.pickups p on p.scheduled_date between b.first_day and b.last_day
    where p.status <> 'merged'
      and not (p.status = 'cancelled' and p.cancel_reason in ('archived', 'one_off'))
    union all
    select o.day, o.client_id, 'projected', 'recurring'::public.pickup_source
    from bounds b
    cross join lateral public.schedule_occurrences(greatest(b.first_day, b.today + 1), b.last_day) as o
    where not exists (
      select 1
      from public.pickups p
      where p.client_id = o.client_id
        and p.service_type_id = o.service_type_id
        and p.planned_date = o.day
        and p.source = 'recurring'
    )
  )
  select
    i.day,
    (count(distinct i.client_id) filter (where i.status <> 'cancelled'))::integer,
    (count(*) filter (where i.status in ('picked_up', 'no_garbage')))::integer,
    (count(*) filter (where i.status = 'skipped'))::integer,
    (count(*) filter (where i.status = 'cancelled'))::integer,
    (count(*) filter (where i.status in ('pending', 'projected')))::integer,
    (count(*) filter (where i.source = 'one_off' and i.status <> 'cancelled'))::integer
  from items i
  group by i.day
  order by i.day
$$;

revoke execute on function public.calendar_month(date) from public, anon;
grant execute on function public.calendar_month(date) to authenticated;

create function public.calendar_day(p_day date)
returns table (
  pickup_id uuid,
  schedule_id uuid,
  client_id uuid,
  client_type public.client_type,
  full_name text,
  company_name text,
  address text,
  settlement text,
  service_type_id uuid,
  service_type_name text,
  source public.pickup_source,
  status text,
  skip_reason public.skip_reason,
  skip_note text,
  cancel_reason public.cancel_reason,
  completed_at timestamptz,
  notes text,
  absent boolean,
  archived boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  with items as (
    select
      p.id as pickup_id, p.schedule_id, p.client_id, p.service_type_id, p.source,
      p.status::text as status, p.skip_reason, p.skip_note, p.cancel_reason,
      p.completed_at, p.notes
    from public.pickups p
    where p.scheduled_date = p_day
      and p.status <> 'merged'
      and not (p.status = 'cancelled' and p.cancel_reason in ('archived', 'one_off'))
    union all
    select
      null, o.schedule_id, o.client_id, o.service_type_id, 'recurring',
      'projected', null, null, null, null, null
    from public.schedule_occurrences(p_day, p_day) as o
    where p_day > public.belgrade_today()
      and not exists (
        select 1
        from public.pickups p
        where p.client_id = o.client_id
          and p.service_type_id = o.service_type_id
          and p.planned_date = o.day
          and p.source = 'recurring'
      )
  )
  select
    i.pickup_id, i.schedule_id, i.client_id, c.client_type, c.full_name, c.company_name,
    c.address, c.settlement, i.service_type_id, st.name, i.source, i.status,
    i.skip_reason, i.skip_note, i.cancel_reason, i.completed_at, i.notes,
    exists (
      select 1 from public.client_absences a
      where a.client_id = i.client_id and p_day between a.start_date and a.end_date
    ),
    c.archived_at is not null
  from items i
  join public.clients c on c.id = i.client_id
  join public.service_types st on st.id = i.service_type_id
  order by coalesce(nullif(btrim(c.company_name), ''), c.full_name), st.sort_order, st.name
$$;

revoke execute on function public.calendar_day(date) from public, anon;
grant execute on function public.calendar_day(date) to authenticated;

-- ---------------------------------------------------------------------------
-- 13. Istorija
-- ---------------------------------------------------------------------------
-- Dan odvoza je scheduled_date (dan kad je stvarno završen), najkasnije danas.
-- Spojeni se ne broje; otkazivanja zbog arhive i otkazane jednokratne usluge ne ulaze.
-- Nedelja počinje ponedeljkom (date_trunc 'week' je ISO).

create function public.pickup_stats(p_from date, p_to date, p_bucket text)
returns table (
  period_start date,
  picked_up integer,
  no_garbage integer,
  skipped integer,
  cancelled_client integer,
  absent integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  with params as (
    select p_bucket as unit, least(p_to, public.belgrade_today()) as last_day
    where p_bucket in ('day', 'week', 'month')
      and p_from is not null
      and p_to is not null
      and p_to >= p_from
      and p_to - p_from <= 1100
  ),
  periods as (
    select g::date as period_start
    from params pr
    cross join lateral generate_series(
      date_trunc(pr.unit, p_from::timestamp),
      date_trunc(pr.unit, p_to::timestamp),
      ('1 ' || pr.unit)::interval
    ) as g
  ),
  counted as (
    select date_trunc(pr.unit, p.scheduled_date::timestamp)::date as period_start,
           p.status, p.cancel_reason
    from params pr
    join public.pickups p on p.scheduled_date between p_from and pr.last_day
    where p.status in ('picked_up', 'no_garbage', 'skipped', 'cancelled')
      and (p.status <> 'cancelled' or p.cancel_reason in ('client', 'absence'))
  )
  select
    per.period_start,
    (count(c.status) filter (where c.status = 'picked_up'))::integer,
    (count(c.status) filter (where c.status = 'no_garbage'))::integer,
    (count(c.status) filter (where c.status = 'skipped'))::integer,
    (count(c.status) filter (where c.status = 'cancelled' and c.cancel_reason = 'client'))::integer,
    (count(c.status) filter (where c.status = 'cancelled' and c.cancel_reason = 'absence'))::integer
  from periods per
  left join counted c on c.period_start = per.period_start
  group by per.period_start
  order by per.period_start
$$;

revoke execute on function public.pickup_stats(date, date, text) from public, anon;
grant execute on function public.pickup_stats(date, date, text) to authenticated;

create function public.pickup_stats_by_type(p_from date, p_to date)
returns table (
  service_type_id uuid,
  service_type_name text,
  is_active boolean,
  picked_up integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  select st.id, st.name, st.is_active, count(p.id)::integer
  from public.service_types st
  left join public.pickups p
    on p.service_type_id = st.id
   and p.status = 'picked_up'
   and p.scheduled_date between p_from and least(p_to, public.belgrade_today())
  group by st.id
  having st.is_active or count(p.id) > 0
  order by st.sort_order, st.name
$$;

revoke execute on function public.pickup_stats_by_type(date, date) from public, anon;
grant execute on function public.pickup_stats_by_type(date, date) to authenticated;

create function public.client_pickup_totals()
returns table (
  client_id uuid,
  client_type public.client_type,
  full_name text,
  company_name text,
  address text,
  settlement text,
  archived boolean,
  total_picked_up integer,
  month_picked_up integer,
  skipped integer,
  no_garbage integer,
  cancelled integer,
  last_picked_up date
)
language sql
stable
security invoker
set search_path = ''
as $$
  with bounds as (
    select public.belgrade_today() as today,
           date_trunc('month', public.belgrade_today()::timestamp)::date as month_start
  )
  select
    c.id, c.client_type, c.full_name, c.company_name, c.address, c.settlement,
    c.archived_at is not null,
    (count(p.id) filter (where p.status = 'picked_up'))::integer,
    (count(p.id) filter (where p.status = 'picked_up' and p.scheduled_date >= b.month_start))::integer,
    (count(p.id) filter (where p.status = 'skipped'))::integer,
    (count(p.id) filter (where p.status = 'no_garbage'))::integer,
    (count(p.id) filter (where p.status = 'cancelled' and p.cancel_reason in ('client', 'absence')))::integer,
    max(p.scheduled_date) filter (where p.status = 'picked_up')
  from bounds b
  cross join public.clients c
  left join public.pickups p
    on p.client_id = c.id
   and p.scheduled_date <= b.today
  group by c.id, b.month_start
  order by coalesce(nullif(btrim(c.company_name), ''), c.full_name)
$$;

revoke execute on function public.client_pickup_totals() from public, anon;
grant execute on function public.client_pickup_totals() to authenticated;

create function public.monthly_report(p_month date)
returns table (
  client_id uuid,
  client_type public.client_type,
  full_name text,
  company_name text,
  address text,
  settlement text,
  service_type_id uuid,
  service_type_name text,
  service_type_sort integer,
  picked_up integer,
  no_garbage integer,
  skipped integer,
  cancelled integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  with bounds as (
    select
      date_trunc('month', p_month::timestamp)::date as first_day,
      least(
        (date_trunc('month', p_month::timestamp) + interval '1 month - 1 day')::date,
        public.belgrade_today()
      ) as last_day
  )
  select
    c.id, c.client_type, c.full_name, c.company_name, c.address, c.settlement,
    st.id, st.name, st.sort_order,
    (count(*) filter (where p.status = 'picked_up'))::integer,
    (count(*) filter (where p.status = 'no_garbage'))::integer,
    (count(*) filter (where p.status = 'skipped'))::integer,
    (count(*) filter (where p.status = 'cancelled'))::integer
  from bounds b
  join public.pickups p on p.scheduled_date between b.first_day and b.last_day
  join public.clients c on c.id = p.client_id
  join public.service_types st on st.id = p.service_type_id
  where p.status in ('picked_up', 'no_garbage', 'skipped', 'cancelled')
    and (p.status <> 'cancelled' or p.cancel_reason in ('client', 'absence'))
  group by c.id, st.id
  order by coalesce(nullif(btrim(c.company_name), ''), c.full_name), c.id, st.sort_order, st.name
$$;

revoke execute on function public.monthly_report(date) from public, anon;
grant execute on function public.monthly_report(date) to authenticated;

-- ---------------------------------------------------------------------------
-- 14. Push: pretplata i preuzimanje podsetnika
-- ---------------------------------------------------------------------------

create function public.save_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Prijava je obavezna.' using errcode = '42501';
  end if;

  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(nullif(btrim(p_user_agent), ''), 500))
  on conflict (endpoint) do update
  set user_id = excluded.user_id,
      p256dh = excluded.p256dh,
      auth = excluded.auth,
      user_agent = excluded.user_agent
  returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function public.save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;

-- Atomski „preuzima“ jednokratne usluge na čekanju za dan koje još nisu podsećene:
-- dva istovremena poziva (cron i after() u akciji) ne dobijaju iste redove.
-- Samo za server (service_role, lib/push/).
create function public.claim_due_reminders(p_day date)
returns table (pickup_id uuid, client_id uuid, service_type_id uuid)
language sql
volatile
security invoker
set search_path = ''
as $$
  update public.pickups p
  set reminded_at = now()
  from public.clients c
  where c.id = p.client_id
    and c.archived_at is null
    and p.source = 'one_off'
    and p.status = 'pending'
    and p.scheduled_date = p_day
    and p.reminded_at is null
  returning p.id, p.client_id, p.service_type_id
$$;

revoke execute on function public.claim_due_reminders(date) from public, anon, authenticated;
grant execute on function public.claim_due_reminders(date) to service_role;
