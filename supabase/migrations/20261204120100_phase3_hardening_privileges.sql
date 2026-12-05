-- Korak 0 faze 3: prijavljeni korisnik više ne piše direktno u pickups i route_days.
--
-- Pokreće se ručno u Supabase SQL Editor-u (MCP za REVOKE i DROP traži potvrdu koja se
-- u VS Code-u ne vidi), i to tek POSLE 20261204120000_phase3_hardening.sql. Tada sve
-- izmene odvoza i rute idu kroz security definer funkcije, pa aplikaciji ova prava ne trebaju.
-- Sve naredbe se mogu ponoviti bez štete.

-- ---------------------------------------------------------------------------
-- 1. Prava: ostaje samo čitanje (SELECT)
-- ---------------------------------------------------------------------------

revoke insert, update on table public.pickups, public.route_days from authenticated;

-- ---------------------------------------------------------------------------
-- 2. Politike za upis
-- ---------------------------------------------------------------------------
-- Bez prava INSERT/UPDATE ove politike ništa ne dozvoljavaju, pa se brišu. Ako bi neko
-- kasnije greškom vratio prava, RLS bez politike i dalje odbija direktan upis.

drop policy if exists "Prijavljeni dodaju odvoze" on public.pickups;
drop policy if exists "Prijavljeni menjaju odvoze" on public.pickups;
drop policy if exists "Prijavljeni dodaju dane rute" on public.route_days;
drop policy if exists "Prijavljeni menjaju dane rute" on public.route_days;

-- ---------------------------------------------------------------------------
-- 3. Provera: u oba reda citanje = true, a dodavanje, izmena i brisanje = false
-- ---------------------------------------------------------------------------

select t.tabela,
       has_table_privilege('authenticated', t.tabela, 'SELECT') as citanje,
       has_table_privilege('authenticated', t.tabela, 'INSERT') as dodavanje,
       has_table_privilege('authenticated', t.tabela, 'UPDATE') as izmena,
       has_table_privilege('authenticated', t.tabela, 'DELETE') as brisanje
from (values ('public.pickups'), ('public.route_days')) as t (tabela);
