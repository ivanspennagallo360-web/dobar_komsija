-- Prava za Data API (PostgREST).
-- Novi Supabase projekti ne daju automatski SELECT/INSERT/UPDATE/DELETE ulogama
-- anon i authenticated na nove tabele, pa ih dajemo eksplicitno.
-- Prava prate RLS politike iz početne migracije:
-- - authenticated: samo operacije za koje postoji politika
-- - anon: ništa (neprijavljen korisnik ne vidi podatke)
-- - service_role: pun pristup za serverske/administrativne poslove (ključ se ne koristi u aplikaciji)

grant select, update on table public.profiles to authenticated;
grant select, insert, update on table public.service_types to authenticated;
grant select, insert, update on table public.clients to authenticated;
grant select, insert, update, delete on table public.client_schedules to authenticated;
grant select, insert, update on table public.pickups to authenticated;

grant select, insert, update, delete on table
  public.profiles,
  public.service_types,
  public.clients,
  public.client_schedules,
  public.pickups
to service_role;
