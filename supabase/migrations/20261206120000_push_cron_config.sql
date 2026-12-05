-- Podešavanje za push cron: adresa aplikacije i lozinka (CRON_SECRET) u Vault-u.
--
-- Poziva je samo tajni ključ (service_role), skriptom koja čita .env.local, pa lozinka
-- ne prolazi kroz SQL Editor, logove upita ni fajlove migracija. Ista funkcija služi i
-- za promenu adrese ili lozinke kasnije (vrednosti se zamenjuju).

create or replace function public.set_push_cron_config(p_app_url text, p_cron_secret text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_app_url is null or p_app_url !~ '^https://[A-Za-z0-9.-]+$' then
    raise exception 'Adresa aplikacije mora biti https://… bez putanje.' using errcode = '22023';
  end if;
  if p_cron_secret is null or length(p_cron_secret) < 32 then
    raise exception 'Lozinka za cron je prekratka.' using errcode = '22023';
  end if;

  select id into v_id from vault.secrets where name = 'dk_app_url';
  if v_id is null then
    perform vault.create_secret(p_app_url, 'dk_app_url', 'Adresa aplikacije (push cron)');
  else
    perform vault.update_secret(v_id, p_app_url);
  end if;

  select id into v_id from vault.secrets where name = 'dk_cron_secret';
  if v_id is null then
    perform vault.create_secret(p_cron_secret, 'dk_cron_secret', 'Bearer za /api/push/podsetnici');
  else
    perform vault.update_secret(v_id, p_cron_secret);
  end if;
end;
$$;

revoke execute on function public.set_push_cron_config(text, text) from public, anon, authenticated;
grant execute on function public.set_push_cron_config(text, text) to service_role;
