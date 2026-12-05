-- Faza 2: status „Spojeno“ za odvoz koji je spojen sa drugim odvozom istog klijenta.
--
-- Posebna migracija: apply_migration izvršava fajl u jednoj transakciji, a Postgres
-- ne dozvoljava da se nova enum vrednost koristi u transakciji u kojoj je dodata.

alter type public.pickup_status add value if not exists 'merged';
