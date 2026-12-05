-- Faza 3, migracija A: razlog otkazivanja „Klijent odsutan“.
--
-- Posebna migracija, iz istog razloga kao 'merged' u fazi 2: Postgres ne dozvoljava da
-- se nova enum vrednost koristi u transakciji u kojoj je dodata.

alter type public.cancel_reason add value if not exists 'absence';
