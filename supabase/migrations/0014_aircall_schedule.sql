-- 0014 (24 Dec 2026): run LAST – after 0013, after the aircall-sync function is deployed, and after the Aircall key is in app_secrets.
-- Minutes 5, 15, 25 … so it never starts together with the Zoho sync (0, 10, 20 …).
select cron.schedule('aircall-sync-10min', '5-59/10 * * * *', $$
  select net.http_post(
    url := 'https://pjwuyoyaniobllmtulbh.supabase.co/functions/v1/aircall-sync',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', (select value from public.app_secrets where name = 'sync_key')),
    body := '{"action":"sync"}'::jsonb,
    timeout_milliseconds := 150000);
$$);
