-- Surrey dashboard core schema. Zoho is the source of truth; these tables are a copy kept in sync.
-- Writes only happen with the service-role key (sync worker / webhook). The website only reads.

create table if not exists admins (
  email text primary key,
  name text,
  added_at timestamptz default now()
);

create table if not exists teams (
  role_name text primary key,           -- Zoho role name
  team text not null,                   -- Counselor, Branch Manager, Marketing, Filing Head, Filing Team, ...
  office text not null default 'India'  -- India / Canada
);

create table if not exists branches (
  code text primary key,                -- ludhiana, karnal, surrey
  name text not null,
  office text not null,
  tz text not null,
  manager_id text,
  monthly_target int default 0
);

create table if not exists staff (
  id text primary key,                  -- Zoho CRM user id
  full_name text not null,
  email text,
  role_id text,
  role_name text,
  profile_name text,
  team text,
  office text,
  branch text references branches(code),
  tz text default 'Asia/Kolkata',
  status text,
  in_scope boolean default true,        -- part of the daily warning emails
  warning_level int default 0,
  warning_note text,
  updated_at timestamptz default now()
);

create table if not exists leads (
  id text primary key,
  full_name text,
  owner_id text,
  created_by_id text,
  modified_by_id text,
  lead_source text,
  lead_status text,
  created_time timestamptz,
  modified_time timestamptz,
  synced_at timestamptz default now()
);
create index if not exists leads_owner_created on leads(owner_id, created_time);
create index if not exists leads_creator_created on leads(created_by_id, created_time);
create index if not exists leads_modby on leads(modified_by_id, modified_time);

create table if not exists calls (
  id text primary key,
  subject text,
  owner_id text,
  created_by_id text,
  call_type text,
  call_status text,                     -- Outgoing_Call_Status (Scheduled, Completed, Overdue, Cancelled)
  call_start_time timestamptz,
  duration_sec int,
  what_id text,
  se_module text,
  created_time timestamptz,
  modified_time timestamptz,
  synced_at timestamptz default now()
);
create index if not exists calls_creator_created on calls(created_by_id, created_time);
create index if not exists calls_owner_status on calls(owner_id, call_status);
create index if not exists calls_what on calls(what_id);

create table if not exists tasks (
  id text primary key,
  subject text,
  owner_id text,
  created_by_id text,
  status text,
  priority text,
  due_date date,
  closed_time timestamptz,
  what_id text,
  se_module text,
  created_time timestamptz,
  modified_time timestamptz,
  synced_at timestamptz default now()
);
create index if not exists tasks_owner on tasks(owner_id, status, due_date);
create index if not exists tasks_creator_created on tasks(created_by_id, created_time);

create table if not exists notes (
  id text primary key,
  created_by_id text,
  parent_id text,
  parent_module text,
  created_time timestamptz,
  synced_at timestamptz default now()
);
create index if not exists notes_creator_created on notes(created_by_id, created_time);
create index if not exists notes_parent on notes(parent_id);

create table if not exists deals (
  id text primary key,
  deal_name text,
  owner_id text,
  counselor_owner_id text,
  created_by_id text,
  modified_by_id text,
  stage text,
  amount numeric,
  date_confirmation date,
  initial_payment text,
  created_time timestamptz,
  modified_time timestamptz,
  synced_at timestamptz default now()
);
create index if not exists deals_counselor_conf on deals(counselor_owner_id, date_confirmation);

create table if not exists attendance (
  email text not null,
  day date not null,
  status text,
  first_in text,
  last_out text,
  total_hours text,
  raw jsonb,
  synced_at timestamptz default now(),
  primary key (email, day)
);

create table if not exists sign_requests (
  id text primary key,
  name text,
  owner_email text,
  status text,
  created_time timestamptz,
  synced_at timestamptz default now()
);

create table if not exists email_log (
  id bigserial primary key,
  sent_at timestamptz default now(),
  kind text,                 -- staff_daily, reminder_3pm, branch, boss, preview
  staff_id text,
  to_addr text,
  cc_addr text,
  subject text,
  message_id text,
  test_mode boolean default true,
  html text
);
create index if not exists email_log_staff on email_log(staff_id, sent_at desc);

create table if not exists sync_state (
  module text primary key,
  cursor timestamptz,
  last_run timestamptz,
  last_rows int,
  last_error text
);

create table if not exists sync_runs (
  id bigserial primary key,
  started_at timestamptz default now(),
  finished_at timestamptz,
  source text,               -- github-15min, webhook, manual
  ok boolean,
  rows jsonb,
  error text
);

-- live feed for the website (one small row per change)
create table if not exists live_events (
  id bigserial primary key,
  at timestamptz default now(),
  module text,
  record_id text,
  staff_id text,
  action text,
  label text
);
create index if not exists live_events_at on live_events(at desc);

-- ---------- security: only admins (boss + admin) can read
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where lower(email) = lower(coalesce(auth.jwt()->>'email','')));
$$;

do $$
declare t text;
begin
  foreach t in array array['admins','teams','branches','staff','leads','calls','tasks','notes','deals',
                           'attendance','sign_requests','email_log','sync_state','sync_runs','live_events']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists admin_read on %I', t);
    execute format('create policy admin_read on %I for select to authenticated using (is_admin())', t);
  end loop;
end $$;

-- realtime: website listens to these
alter publication supabase_realtime add table live_events, sync_runs;
