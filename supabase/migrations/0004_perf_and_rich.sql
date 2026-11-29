-- Applied 30 Nov 2026: faster security check (once per query, not per row), lead contact fields,
-- stored first contact time, all-time totals, lead mix and hourly activity.
do $$ declare t text; begin
  foreach t in array array['admins','teams','branches','staff','leads','calls','tasks','notes','deals','attendance','sign_requests','email_log','sync_state','sync_runs','live_events'] loop
    execute format('drop policy if exists admin_read on %I', t);
    execute format('create policy admin_read on %I for select to authenticated using ((select is_admin()))', t);
  end loop; end $$;
alter table leads add column if not exists email text, add column if not exists phone text, add column if not exists mobile text,
  add column if not exists country text, add column if not exists converted boolean default false, add column if not exists first_touch timestamptz;
create extension if not exists pg_trgm with schema extensions;
create index if not exists leads_search on leads using gin ((coalesce(full_name,'')||' '||coalesce(email,'')||' '||coalesce(phone,'')||' '||coalesce(mobile,'')) extensions.gin_trgm_ops);
-- (see Supabase migration history for refresh_first_touch, lead_touch, staff_totals, lead_breakdown, hourly_activity)
