-- Migracija C: podsetnici za sutrašnje usluge (push), posle deploy-a.
--
-- pg_cron svakih 15 minuta između 16 i 22 h po UTC-u (18–24 h u Beogradu, leti i
-- zimi) poziva POST /api/push/podsetnici preko pg_net-a. Da li je u Beogradu prošlo
-- 18 h i šta treba poslati, odlučuje aplikacija (sendDueReminders).
--
-- Adresa aplikacije i lozinka su u Vault-u (dk_app_url, dk_cron_secret) i upisuju se
-- posebno, ne u ovom fajlu: funkcijom set_push_cron_config, koju poziva skripta sa
-- tajnim ključem (vidi 20261206120000_push_cron_config.sql).

create extension if not exists pg_net;

-- Ponovno pokretanje zamenjuje postojeći posao istog imena.
select cron.unschedule(jobid) from cron.job where jobname = 'dk-push-reminders';

select cron.schedule(
  'dk-push-reminders',
  '*/15 16-22 * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'dk_app_url') || '/api/push/podsetnici',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'dk_cron_secret'),
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  )
  where exists (select 1 from vault.decrypted_secrets where name = 'dk_app_url')
    and exists (select 1 from vault.decrypted_secrets where name = 'dk_cron_secret');
  $$
);
