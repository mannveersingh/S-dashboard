-- Filing department (India) collection targets, set by Mannveer in the dashboard "Filing targets" tab.
-- The filing emails (surrey-email-assets, worker/src/filing.py) read this table on every run.
--   staff_id empty  = default for every filing officer
--   staff_id filled = personal target for that officer (overrides the default)
-- Valid from start_date (1st of a month) until a newer row replaces it.
-- "Collected" = Deals owned by the officer with Second_Payment_Confermation = 'Yes',
--               counted on Second_Payment_Date_Confirmation, amount Second_Payment2 (Indian Rupee).
create table if not exists filing_targets (
  id bigint generated always as identity primary key,
  staff_id text references staff(id) on delete cascade,
  start_date date not null,
  monthly_target numeric not null check (monthly_target >= 0),
  daily_target numeric not null check (daily_target >= 0),
  note text,
  updated_by text default (auth.jwt() ->> 'email'),
  updated_at timestamptz default now()
);
create unique index if not exists filing_targets_uq on filing_targets (coalesce(staff_id, '*'), start_date);

alter table filing_targets enable row level security;
drop policy if exists admin_read on filing_targets;
drop policy if exists admin_write on filing_targets;
create policy admin_read on filing_targets for select to authenticated using (is_admin());
create policy admin_write on filing_targets for all to authenticated using (is_admin()) with check (is_admin());

insert into filing_targets (staff_id, start_date, monthly_target, daily_target, note, updated_by)
values (null, '2026-12-01', 528000, 66000, 'Mannveer 13 Dec 2026 – every filing officer', 'mannveer@surreyic.com')
on conflict do nothing;
