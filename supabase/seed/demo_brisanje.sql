-- Brisanje demo podataka (demo_podaci.sql), pre pravog rada.
--
-- Pokreće se samo uz potvrdu. Ako MCP odbije DELETE, pokreće se u Supabase SQL Editor-u.
-- Briše sve što pripada klijentima sa oznakom [demo-faza-3] u napomeni:
-- odvoze (i one dodate ručno tokom provera), rasporede, odsustva (faza 3) i klijente.
-- Ponovno pokretanje ne radi ništa.

do $$
declare
  v_marker constant text := '[demo-faza-3]';
  v_clients uuid[];
  v_round integer;
  v_pickups integer := 0;
  v_schedules integer;
  v_deleted_clients integer;
  v_unmarked integer;
begin
  select array_agg(c.id) into v_clients
  from public.clients c
  where strpos(c.notes, v_marker) > 0;

  if v_clients is null then
    raise notice 'Nema demo podataka; ništa nije obrisano.';
    return;
  end if;

  -- Isti ključ kao prepare_today: cron ne pravi nove odvoze dok brisanje traje.
  perform pg_advisory_xact_lock(7351001);

  -- Odvozi: prvo oni na koje niko ne pokazuje (merged_into_id je „on delete restrict“),
  -- pa redom dok ih ima.
  loop
    delete from public.pickups p
    where p.client_id = any (v_clients)
      and not exists (select 1 from public.pickups m where m.merged_into_id = p.id);
    get diagnostics v_round = row_count;
    v_pickups := v_pickups + v_round;
    exit when v_round = 0;
  end loop;

  if exists (select 1 from public.pickups p where p.client_id = any (v_clients)) then
    raise exception 'Neki demo odvozi nisu obrisani (spojeni su sa odvozom drugog klijenta).';
  end if;

  delete from public.client_schedules s where s.client_id = any (v_clients);
  get diagnostics v_schedules = row_count;

  -- Odsustva (client_absences, faza 3) se brišu sama (on delete cascade).
  delete from public.clients c where c.id = any (v_clients);
  get diagnostics v_deleted_clients = row_count;

  select count(*) into v_unmarked
  from public.clients c
  where c.full_name like 'Demo %';

  raise notice 'Obrisano: % klijenata, % rasporeda, % odvoza.', v_deleted_clients, v_schedules, v_pickups;
  if v_unmarked > 0 then
    raise notice 'Ostalo je % klijenata čije ime počinje sa „Demo“, a nemaju oznaku %. Proveri ih ručno.',
      v_unmarked, v_marker;
  end if;
end
$$;
