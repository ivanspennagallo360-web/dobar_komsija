-- Dobar Komšija: početna šema (faza 1)
-- Klijenti, rasporedi, odvozi, tipovi usluga i profili, sa RLS-om.
-- Kodovi u bazi su na engleskom; srpske nazive daje UI (lib/labels.ts).

-- ---------------------------------------------------------------------------
-- Enum tipovi
-- ---------------------------------------------------------------------------

create type public.client_type as enum ('household', 'business');
create type public.building_type as enum ('house', 'apartment_building');
create type public.location_accuracy as enum ('exact', 'approximate', 'manual');
create type public.recurrence_type as enum ('weekly', 'interval');
create type public.pickup_status as enum ('pending', 'picked_up', 'skipped', 'no_garbage', 'cancelled');
create type public.pickup_source as enum ('recurring', 'one_off');
create type public.skip_reason as enum ('gate_locked', 'nobody_home', 'no_access', 'other');

-- ---------------------------------------------------------------------------
-- updated_at
-- ---------------------------------------------------------------------------

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Profil se pravi automatski za svakog novog korisnika.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, new.raw_user_meta_data ->> 'full_name')
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Trigger funkcija se ne poziva preko API-ja.
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Korisnici napravljeni pre ove migracije takođe dobijaju profil.
insert into public.profiles (id, full_name)
select id, raw_user_meta_data ->> 'full_name'
from auth.users
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- service_types
-- ---------------------------------------------------------------------------

create table public.service_types (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Naziv je jedinstven bez obzira na velika i mala slova.
create unique index service_types_name_key on public.service_types (lower(btrim(name)));

create trigger service_types_set_updated_at
  before update on public.service_types
  for each row execute function public.set_updated_at();

insert into public.service_types (name, sort_order) values
  ('Redovan otpad', 10),
  ('Krupni otpad', 20),
  ('Šut', 30);

-- ---------------------------------------------------------------------------
-- clients
-- ---------------------------------------------------------------------------

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  client_type public.client_type not null default 'household',
  full_name text not null check (char_length(btrim(full_name)) > 0),
  company_name text,
  address text not null check (char_length(btrim(address)) > 0),
  settlement text not null default 'Kragujevac' check (char_length(btrim(settlement)) > 0),
  building_type public.building_type not null default 'house',
  entrance text,
  floor text,
  apartment_number text,
  entry_code text,
  phone text check (phone ~ '^\+381[1-9][0-9]{6,9}$'),
  notes text,
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  location_accuracy public.location_accuracy,
  archived_at timestamptz,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint clients_company_name_required check (
    client_type <> 'business'
    or (company_name is not null and char_length(btrim(company_name)) > 0)
  ),
  constraint clients_house_has_no_unit check (
    building_type <> 'house'
    or (entrance is null and floor is null and apartment_number is null)
  ),
  constraint clients_coordinates_pair check ((latitude is null) = (longitude is null)),
  constraint clients_accuracy_with_coordinates check ((location_accuracy is null) = (latitude is null))
);

-- Aktivni klijenti (archived_at is null) su skoro svi upiti.
create index clients_active_idx on public.clients (full_name) where archived_at is null;
create index clients_created_by_idx on public.clients (created_by);

create trigger clients_set_updated_at
  before update on public.clients
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- client_schedules (najviše jedan po klijentu)
-- ---------------------------------------------------------------------------

create table public.client_schedules (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null unique references public.clients (id) on delete cascade,
  service_type_id uuid not null references public.service_types (id),
  recurrence_type public.recurrence_type not null,
  -- ISO dani: 1 = ponedeljak … 7 = nedelja
  weekdays smallint[],
  interval_days smallint,
  -- Termini za interval: anchor_date + k * interval_days
  anchor_date date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint client_schedules_weekly_check check (
    recurrence_type <> 'weekly'
    or (
      weekdays is not null
      and cardinality(weekdays) between 1 and 7
      and weekdays <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]
      and interval_days is null
    )
  ),
  constraint client_schedules_interval_check check (
    recurrence_type <> 'interval'
    or (
      interval_days between 2 and 60
      and anchor_date is not null
      and weekdays is null
    )
  )
);

create index client_schedules_service_type_id_idx on public.client_schedules (service_type_id);

create trigger client_schedules_set_updated_at
  before update on public.client_schedules
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- pickups (u fazi 1 samo tabela; generisanje i UI dolaze u fazi 2)
-- ---------------------------------------------------------------------------

create table public.pickups (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete restrict,
  service_type_id uuid not null references public.service_types (id),
  source public.pickup_source not null,
  schedule_id uuid references public.client_schedules (id) on delete set null,
  -- Originalni datum po rasporedu; ne menja se.
  planned_date date not null,
  -- Trenutni datum; pomera se kad se odvoz prenese na sutra.
  scheduled_date date not null,
  status public.pickup_status not null default 'pending',
  skip_reason public.skip_reason,
  skip_note text,
  completed_at timestamptz,
  completed_by uuid references auth.users (id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint pickups_skip_reason_check check ((status = 'skipped') = (skip_reason is not null)),
  constraint pickups_skip_note_check check (
    skip_reason is distinct from 'other'
    or (skip_note is not null and char_length(btrim(skip_note)) > 0)
  ),
  -- Odvoz po rasporedu se ne pravi dvaput za isti planirani datum.
  constraint pickups_schedule_planned_unique unique (schedule_id, planned_date)
);

create index pickups_scheduled_date_status_idx on public.pickups (scheduled_date, status);
create index pickups_client_id_idx on public.pickups (client_id);
create index pickups_service_type_id_idx on public.pickups (service_type_id);
create index pickups_completed_by_idx on public.pickups (completed_by);

create trigger pickups_set_updated_at
  before update on public.pickups
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- save_client: klijent i raspored se uvek čuvaju zajedno, u jednoj transakciji
-- ---------------------------------------------------------------------------

create function public.save_client(p_client jsonb, p_schedule jsonb default null)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := nullif(p_client ->> 'id', '')::uuid;
begin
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
      (p_schedule ->> 'service_type_id')::uuid,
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
-- RLS: deljena lista. Svaki prijavljeni korisnik čita i menja sve;
-- anon ne vidi ništa. Brisanje klijenata, odvoza i tipova usluga ne postoji.
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.service_types enable row level security;
alter table public.clients enable row level security;
alter table public.client_schedules enable row level security;
alter table public.pickups enable row level security;

-- profiles
create policy "Prijavljeni vide profile"
  on public.profiles for select to authenticated
  using ((select auth.uid()) is not null);

create policy "Korisnik menja svoj profil"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- service_types (nema delete: tip se sakriva preko is_active)
create policy "Prijavljeni vide tipove usluga"
  on public.service_types for select to authenticated
  using ((select auth.uid()) is not null);

create policy "Prijavljeni dodaju tipove usluga"
  on public.service_types for insert to authenticated
  with check ((select auth.uid()) is not null);

create policy "Prijavljeni menjaju tipove usluga"
  on public.service_types for update to authenticated
  using ((select auth.uid()) is not null)
  with check ((select auth.uid()) is not null);

-- clients (nema delete: brisanje je arhiviranje)
create policy "Prijavljeni vide klijente"
  on public.clients for select to authenticated
  using ((select auth.uid()) is not null);

create policy "Prijavljeni dodaju klijente"
  on public.clients for insert to authenticated
  with check ((select auth.uid()) is not null);

create policy "Prijavljeni menjaju klijente"
  on public.clients for update to authenticated
  using ((select auth.uid()) is not null)
  with check ((select auth.uid()) is not null);

-- client_schedules (raspored se može ukloniti)
create policy "Prijavljeni vide rasporede"
  on public.client_schedules for select to authenticated
  using ((select auth.uid()) is not null);

create policy "Prijavljeni dodaju rasporede"
  on public.client_schedules for insert to authenticated
  with check ((select auth.uid()) is not null);

create policy "Prijavljeni menjaju rasporede"
  on public.client_schedules for update to authenticated
  using ((select auth.uid()) is not null)
  with check ((select auth.uid()) is not null);

create policy "Prijavljeni brišu rasporede"
  on public.client_schedules for delete to authenticated
  using ((select auth.uid()) is not null);

-- pickups (nema delete: istorija se čuva)
create policy "Prijavljeni vide odvoze"
  on public.pickups for select to authenticated
  using ((select auth.uid()) is not null);

create policy "Prijavljeni dodaju odvoze"
  on public.pickups for insert to authenticated
  with check ((select auth.uid()) is not null);

create policy "Prijavljeni menjaju odvoze"
  on public.pickups for update to authenticated
  using ((select auth.uid()) is not null)
  with check ((select auth.uid()) is not null);
