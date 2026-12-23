-- 0013 (24 Dec 2026): Aircall copy (calls, recordings, voicemails, missed calls, SMS, availability).
-- Own tables, own log. Nothing here changes the Zoho tables' data or the existing dashboard numbers / emails:
-- Aircall calls ALSO arrive in `calls` through Zoho, so never add aircall_calls to `calls` totals.
-- Run once in the Supabase SQL editor. Safe to run again. The schedule is in 0014 (run that one last).

create table if not exists aircall_numbers (
  id bigint primary key, name text, digits text, country text, tz text, updated_at timestamptz default now());

create table if not exists aircall_users (
  id bigint primary key, name text, email text,
  staff_id text,                          -- Zoho user (staff.id), matched by email, then by exact name
  availability text,                      -- available, offline, in_call, do_not_disturb, on_a_break ...
  updated_at timestamptz default now());

create table if not exists aircall_calls (
  id bigint primary key,
  direction text, status text,            -- inbound / outbound · initial, answered, done
  started_at timestamptz, answered_at timestamptz, ended_at timestamptz,
  duration_sec int, talk_sec int,         -- duration includes ringing; talk = ended - answered
  missed_reason text,
  phone text, phone_key text,             -- phone_key = last 10 digits (matching)
  user_id bigint, number_id bigint,
  contact_name text, transferred_to text,
  tags text[], comments jsonb,
  has_recording boolean default false, has_voicemail boolean default false,
  recording_path text, recording_bytes bigint, voicemail_path text, voicemail_bytes bigint,
  media_tries int default 0,
  lead_id text, contact_id text, zoho_name text,   -- matched Zoho lead / client
  synced_at timestamptz default now());
create index if not exists aircall_calls_started on aircall_calls(started_at);
create index if not exists aircall_calls_user on aircall_calls(user_id, started_at);
create index if not exists aircall_calls_phone on aircall_calls(phone_key, started_at);

create table if not exists aircall_call_events (   -- live events; "ringing_on_agent" = whose phone rang
  id text primary key, call_id bigint, event text, user_id bigint, at timestamptz);
create index if not exists aircall_call_events_at on aircall_call_events(at);

create table if not exists aircall_messages (      -- SMS / WhatsApp, from go-live only
  id text primary key, direction text, status text, body text, phone text, phone_key text,
  number_id bigint, user_id bigint, at timestamptz);
create index if not exists aircall_messages_at on aircall_messages(at);

create table if not exists aircall_status_log (    -- one row per availability change, from go-live only
  id text primary key, user_id bigint, status text, at timestamptz);
create index if not exists aircall_status_log_at on aircall_status_log(at);

create table if not exists aircall_sync_runs (     -- separate from sync_runs, so an Aircall success never hides a Zoho failure
  id bigserial primary key, started_at timestamptz default now(), finished_at timestamptz,
  ok boolean, rows jsonb, error text, synced_to timestamptz);

do $$
declare t text;
begin
  foreach t in array array['aircall_numbers','aircall_users','aircall_calls','aircall_call_events','aircall_messages','aircall_status_log','aircall_sync_runs']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists admin_read on %I', t);
    execute format('create policy admin_read on %I for select to authenticated using (is_admin())', t);
    execute format('revoke all on %I from anon', t);
  end loop;
end $$;

-- phone matching: last 10 digits, so +44 7397… and 07397… are the same number
create or replace function phone_key(p text) returns text language sql immutable parallel safe set search_path = '' as $$
  select case when length(d) >= 10 then right(d, 10) end from (select pg_catalog.regexp_replace(coalesce(p, ''), '\D', '', 'g') d) x;
$$;
create index if not exists leads_phone_key on leads (phone_key(phone));
create index if not exists leads_mobile_key on leads (phone_key(mobile));
create index if not exists contacts_phone_key on contacts (phone_key(phone));
create index if not exists contacts_mobile_key on contacts (phone_key(mobile));

-- links unmatched calls to the newest Zoho lead (or client contact) with the same phone
create or replace function aircall_link_leads() returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update aircall_calls c set lead_id = m.lead_id, contact_id = m.contact_id, zoho_name = m.name
  from (
    select k.phone_key,
      l.id lead_id, ct.id contact_id, coalesce(l.full_name, ct.full_name) name
    from (select distinct phone_key from aircall_calls
          where phone_key is not null and lead_id is null and contact_id is null) k
    left join lateral (select id, full_name from leads
      where phone_key(phone) = k.phone_key or phone_key(mobile) = k.phone_key order by created_time desc nulls last limit 1) l on true
    left join lateral (select id, full_name from contacts
      where phone_key(phone) = k.phone_key or phone_key(mobile) = k.phone_key order by created_time desc nulls last limit 1) ct on true
  ) m
  where c.phone_key = m.phone_key and c.lead_id is null and c.contact_id is null and (m.lead_id is not null or m.contact_id is not null);
  get diagnostics n = row_count; return n;
end $$;
create or replace function aircall_media_bytes() returns bigint language sql stable security definer set search_path = public as $$
  select coalesce(sum(coalesce(recording_bytes, 0) + coalesce(voicemail_bytes, 0)), 0)::bigint from aircall_calls;
$$;
revoke execute on function aircall_link_leads(), aircall_media_bytes() from public, anon, authenticated;
grant execute on function aircall_link_leads(), aircall_media_bytes() to service_role;

-- PRIVATE bucket: no storage policies on purpose. Audio is only reachable through the aircall-sync function, which checks `admins`.
insert into storage.buckets (id, name, public) values ('aircall', 'aircall', false) on conflict (id) do nothing;
