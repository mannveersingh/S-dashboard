-- Targets set by Mannveer in the dashboard "Targets" tab. The email worker (surrey-email-assets) reads this
-- table on every run, so staff emails always show what is set here.
--   kind 'monthly'  : personal monthly retainment target, from start_date (1st of a month) until changed
--                     (end_date empty = keeps going every month). Staff without one get the branch remainder.
--   kind 'deadline' : short target – retained between start_date and end_date (the deadline). Shown at the top of
--                     every 9:30 staff email until the deadline; the boss report lists who missed it the next
--                     working day.
-- Branch monthly targets stay in branches.monthly_target (also edited in the Targets tab).

create table if not exists targets (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('monthly', 'deadline')),
  staff_id text not null references staff(id) on delete cascade,
  start_date date not null,
  end_date date,
  target int not null check (target >= 0),
  note text,
  updated_by text default (auth.jwt() ->> 'email'),
  updated_at timestamptz default now(),
  check (kind = 'monthly' or end_date is not null),
  check (end_date is null or end_date >= start_date)
);
create unique index if not exists targets_monthly_uq on targets (staff_id, start_date) where kind = 'monthly';
create unique index if not exists targets_deadline_uq on targets (staff_id, start_date, end_date) where kind = 'deadline';

alter table targets enable row level security;
drop policy if exists admin_read on targets;
drop policy if exists admin_write on targets;
create policy admin_read on targets for select to authenticated using (is_admin());
create policy admin_write on targets for all to authenticated using (is_admin()) with check (is_admin());

-- admins may change branch monthly targets from the dashboard
drop policy if exists admin_update_target on branches;
create policy admin_update_target on branches for update to authenticated using (is_admin()) with check (is_admin());

-- Starting values = what the emails used until 10 Dec 2026 (worker/config/settings.yaml)
insert into targets (kind, staff_id, start_date, end_date, target, note, updated_by) values
  ('monthly', '1126240000001269033', '2026-12-01', null, 45, 'Mannveer 5 Dec 2026', 'mannveer@surreyic.com'),
  ('monthly', '1126240000001313001', '2026-12-01', null, 45, 'Mannveer 5 Dec 2026', 'mannveer@surreyic.com'),
  ('monthly', '1126240000004401001', '2026-12-01', null, 45, 'Mannveer 5 Dec 2026', 'mannveer@surreyic.com'),
  ('monthly', '1126240000001407001', '2026-12-01', null, 45, 'Mannveer 5 Dec 2026', 'mannveer@surreyic.com'),
  ('monthly', '1126240000004412003', '2026-12-01', null, 21, 'Mannveer 5 Dec 2026', 'mannveer@surreyic.com'),
  ('monthly', '1126240000001581001', '2026-12-01', null, 25, 'Mannveer 5 Dec 2026', 'mannveer@surreyic.com'),
  ('monthly', '1126240000001584001', '2026-12-01', null, 20, 'Mannveer 5 Dec 2026', 'mannveer@surreyic.com'),
  ('monthly', '1126240000018776001', '2026-12-01', null, 10, 'Mannveer 5 Dec 2026', 'mannveer@surreyic.com'),
  ('monthly', '1126240000018708035', '2026-12-01', null, 10, 'Mannveer 5 Dec 2026', 'mannveer@surreyic.com'),
  ('deadline', '1126240000001269033', '2026-12-01', '2026-12-10', 17, 'Mannveer 7 Dec 2026', 'mannveer@surreyic.com'),
  ('deadline', '1126240000001407001', '2026-12-01', '2026-12-10', 17, 'Mannveer 7 Dec 2026', 'mannveer@surreyic.com'),
  ('deadline', '1126240000001313001', '2026-12-01', '2026-12-10', 17, 'Mannveer 7 Dec 2026', 'mannveer@surreyic.com'),
  ('deadline', '1126240000004401001', '2026-12-01', '2026-12-10', 17, 'Mannveer 7 Dec 2026', 'mannveer@surreyic.com'),
  ('deadline', '1126240000007982031', '2026-12-01', '2026-12-10', 17, 'Mannveer 7 Dec 2026', 'mannveer@surreyic.com'),
  ('deadline', '1126240000018776001', '2026-12-01', '2026-12-10', 5,  'Mannveer 7 Dec 2026', 'mannveer@surreyic.com'),
  ('deadline', '1126240000001581001', '2026-12-01', '2026-12-10', 7,  'Mannveer 7 Dec 2026', 'mannveer@surreyic.com'),
  ('deadline', '1126240000001584001', '2026-12-01', '2026-12-10', 5,  'Mannveer 7 Dec 2026', 'mannveer@surreyic.com'),
  ('deadline', '1126240000004412003', '2026-12-01', '2026-12-10', 7,  'Mannveer 7 Dec 2026', 'mannveer@surreyic.com')
on conflict do nothing;
