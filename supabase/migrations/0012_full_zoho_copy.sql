-- 0012 (Mannveer, 23 Dec 2026): the dashboard copies EVERYTHING the daily emails read from Zoho (still READ-ONLY on Zoho).
-- New fields on existing tables, two new modules (Contacts, Meetings = Zoho "Events"), and deactivated users
-- (the staff sync now reads Zoho users type=AllUsers, so `status` becomes 'disabled' when someone is deactivated).
-- Run once in the Supabase SQL editor. Safe to run again.

alter table leads add column if not exists lead_type text;               -- Lead_Type (Cold …) – marketing report
alter table leads add column if not exists office_location text;         -- Office_Location

alter table calls add column if not exists description text;             -- Description – "proper note" check
alter table calls add column if not exists who_id text;                  -- Who_Id (contact)

alter table notes add column if not exists note_content text;            -- Note_Content
alter table notes add column if not exists modified_time timestamptz;

alter table tasks add column if not exists who_id text;                  -- Who_Id (contact)

alter table deals add column if not exists contact_id text;              -- Contact_Name (id) – client phone via contacts
alter table deals add column if not exists group_code text;              -- Group_Code – filing emails
alter table deals add column if not exists initial_payment_request boolean;  -- Initial_Payment_Request – "payment pending" lists
alter table deals add column if not exists reason_of_loss text;          -- Reason_of_loss (accounts)
alter table deals add column if not exists noc_balance numeric;          -- NOC_Balance – filing "due"
alter table deals add column if not exists second_payment_date date;     -- Second_Payment_Date_Confirmation – filing collected

create table if not exists contacts (
  id text primary key,
  full_name text,
  email text,
  phone text,
  mobile text,
  owner_id text,
  created_by_id text,
  created_time timestamptz,
  modified_time timestamptz,
  synced_at timestamptz default now()
);
create index if not exists contacts_owner on contacts(owner_id);

create table if not exists meetings (                                    -- Zoho CRM "Events"
  id text primary key,
  subject text,
  owner_id text,
  created_by_id text,
  start_time timestamptz,
  end_time timestamptz,
  what_id text,
  who_id text,
  se_module text,
  created_time timestamptz,
  modified_time timestamptz,
  synced_at timestamptz default now()
);
create index if not exists meetings_owner_start on meetings(owner_id, start_time);

alter table sign_requests add column if not exists modified_time timestamptz;

-- same rule as every other table: only signed-in admins can read; only the service role writes
do $$
declare t text;
begin
  foreach t in array array['contacts','meetings']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists admin_read on %I', t);
    execute format('create policy admin_read on %I for select to authenticated using (is_admin())', t);
    execute format('revoke all on %I from anon', t);
  end loop;
end $$;
