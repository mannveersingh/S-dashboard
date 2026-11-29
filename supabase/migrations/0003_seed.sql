-- Who can log in (edit any time: insert/delete rows)
insert into admins(email,name) values
 ('mannveer@surreyic.com','Mannveer Singh'),
 ('bsidhu@surreyic.ca','Boota Sidhu'),
 ('bsidhu@surreyic.com','Boota Sidhu'),
 ('gsidhu@surreyic.ca','Gurjot Singh Sidhu'),
 ('psidhu@surreyic.ca','Preet Sidhu')
on conflict do nothing;

insert into branches(code,name,office,tz,manager_id,monthly_target) values
 ('ludhiana','Ludhiana','India','Asia/Kolkata','1126240000001503001',300),
 ('karnal','Karnal','India','Asia/Kolkata','1126240000009158005',50),
 ('surrey','Surrey (Canada)','Canada','America/Vancouver','1126240000001739001',200)
on conflict (code) do update set name=excluded.name, monthly_target=excluded.monthly_target, manager_id=excluded.manager_id;

insert into teams(role_name,team,office) values
 ('CEO','Leadership','Canada'), ('Administration','Leadership','India'),
 ('Branch Manager','Branch Manager','India'), ('Manager Canada Team','Branch Manager','Canada'),
 ('Counselor','Counselor','India'), ('OTC Department','Counselor','India'),
 ('Sales Canada Team','Counselor','Canada'), ('Admission Counselor','Counselor','India'),
 ('Marketing Department','Marketing','India'),
 ('Filling Department Head','Filing Head','India'), ('Filing Head Canada Team','Filing Head','Canada'),
 ('Filling Department','Filing Team','India'), ('Filing Canada Team','Filing Team','Canada'),
 ('Account Department','Accounts','India'),
 ('Front Desk','Front Desk','India'), ('Receptionist Canada Team','Front Desk','Canada'),
 ('Team coordinator','Coordinator','India')
on conflict (role_name) do update set team=excluded.team, office=excluded.office;

-- 0004 lockdown (applied as a separate migration)
revoke execute on function is_admin() from public, anon;
grant execute on function is_admin() to authenticated;
revoke execute on function daily_stats(date,date) from public, anon;
revoke execute on function open_items() from public, anon;
revoke execute on function user_timeline(text,date) from public, anon;
grant execute on function daily_stats(date,date), open_items(), user_timeline(text,date) to authenticated;

-- 0005 app_secrets: server-only store for the Zoho refresh token (no RLS policies = service role only)
create table if not exists app_secrets (name text primary key, value text not null, updated_at timestamptz default now());
alter table app_secrets enable row level security;
revoke all on app_secrets from anon, authenticated;
