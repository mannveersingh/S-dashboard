-- 0011 (Mannveer, 23 Dec 2026): new Canada role "Sales and Filings Coordinator" (Zoho role id 1126240000021359063,
-- Gurinder Singh + Pooja Sharma). Shown like Sales Canada Team: team Counselor, office Canada -> branch surrey, Pacific time.
-- zoho-sync / workers/sync/sync.py mark the role in_scope (Targets tab). The daily emails got the role the same day
-- (surrey-email-assets settings.yaml offices.canada.roles).
insert into teams(role_name, team, office) values ('Sales and Filings Coordinator', 'Counselor', 'Canada')
on conflict (role_name) do update set team = excluded.team, office = excluded.office;
