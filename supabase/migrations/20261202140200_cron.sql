-- Faza 2: priprema dana preko pg_cron-a.
--
-- Posao se pokreće svakog sata u :05 po UTC-u. Tako pokriva 00:05 po beogradskom
-- vremenu i leti (UTC+2) i zimi (UTC+1), a ako jedan prolaz ne uspe, sledeći to ispravlja.
-- Radi kao postgres (vlasnik tabela, zaobilazi RLS). auth.uid() je tada null, a
-- prepare_today ga ne koristi. Aplikacija takođe poziva prepare_today pri otvaranju
-- dana, za slučaj da cron zakasni.

create extension if not exists pg_cron with schema pg_catalog;

grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

-- cron.schedule sa istim imenom menja postojeći posao, pa je ponovno pokretanje bezbedno.
select cron.schedule('dk-prepare-today', '5 * * * *', $$select public.prepare_today()$$);
