-- 17 Dec 2026 (Mannveer): Marketing team daily Sales Team Lead Report – one row per report day, written by the email
-- worker (GitHub Actions, service key) right after it builds the email. The dashboard "Marketing" tab reads it.
create table if not exists marketing_daily (
  day date primary key,
  data jsonb not null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
alter table marketing_daily enable row level security;
drop policy if exists admin_read on marketing_daily;
create policy admin_read on marketing_daily for select to authenticated using ((select is_admin()));
revoke all on marketing_daily from anon;
