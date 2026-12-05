-- Ispravke posle review-a faze 1: prava na tabele i nekorišćen indeks.
-- Pokreće se ručno u Supabase SQL Editor-u (MCP traži potvrdu za REVOKE/DROP).
-- Sve naredbe se mogu ponoviti bez štete.

-- ---------------------------------------------------------------------------
-- 1. Prava: anon i authenticated nemaju TRUNCATE, REFERENCES, TRIGGER i MAINTAIN
-- ---------------------------------------------------------------------------
-- Supabase ih daje podrazumevano. Preko Data API-ja nisu dostupna, ali TRUNCATE
-- zaobilazi RLS, pa ih uklanjamo (odbrana u dubinu). Ostaju samo prava iz api_grants.

revoke truncate, references, trigger, maintain on table
  public.profiles,
  public.service_types,
  public.clients,
  public.client_schedules,
  public.pickups
from anon, authenticated;

-- Isto i za tabele koje buduće migracije (uloga postgres) naprave u public.
-- SELECT/INSERT/UPDATE/DELETE se i dalje daju eksplicitno u svakoj migraciji.
alter default privileges for role postgres in schema public
  revoke truncate, references, trigger, maintain on tables from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Indeks koji nijedan upit ne koristi
-- ---------------------------------------------------------------------------
-- Lista se sortira u aplikaciji, a za ~100 klijenata Postgres ionako čita celu tabelu.

drop index if exists public.clients_active_idx;

