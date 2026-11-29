-- Calls are counted by OWNER (Aircall logs calls as created by the integration user).
-- Numbers the dashboard shows. Each function reads the synced copies only.

create or replace view lead_touch with (security_invoker = true) as
select l.id, l.full_name, l.owner_id, l.created_by_id, l.lead_source, l.lead_status, l.created_time,
       (select min(t) from (
          select min(c.created_time) t from calls c where c.what_id = l.id and coalesce(c.call_status,'') <> 'Cancelled'
          union all
          select min(n.created_time) from notes n where n.parent_id = l.id) x) as first_touch
from leads l;

-- every action a user did in Zoho (used for "active time")
create or replace view user_events with (security_invoker = true) as
          select created_by_id sid, created_time ts, 'lead created' kind from leads where created_by_id is not null
union all select modified_by_id, modified_time, 'lead updated' from leads where modified_by_id is not null
union all select owner_id, created_time, 'call' from calls where owner_id is not null
union all select created_by_id, created_time, 'task created' from tasks where created_by_id is not null
union all select owner_id, closed_time, 'task closed' from tasks where closed_time is not null
union all select created_by_id, created_time, 'note' from notes where created_by_id is not null
union all select created_by_id, created_time, 'deal created' from deals where created_by_id is not null
union all select modified_by_id, modified_time, 'deal updated' from deals where modified_by_id is not null;

-- one row per user per local day
create or replace function daily_stats(p_from date, p_to date)
returns table (
  staff_id text, day date,
  leads_assigned int, leads_created int, leads_contacted_24h int, leads_untouched int, lead_updates int,
  calls_made int, call_minutes numeric, calls_scheduled int, calls_missed int, calls_cancelled int,
  notes int, tasks_created int, tasks_completed int, deals_created int, deal_updates int, retained int,
  active_minutes numeric, first_activity timestamptz, last_activity timestamptz)
language sql stable security invoker set search_path = public as $$
with st as (select id, coalesce(tz,'Asia/Kolkata') tz from staff),
rng as (select (p_from::timestamp - interval '1 day') a, (p_to::timestamp + interval '2 day') b),
m as (
  select l.owner_id sid, l.created_time ts, 'assigned' k, 1::numeric v from lead_touch l, rng where l.created_time between rng.a and rng.b
  union all select l.owner_id, l.created_time, 'c24', 1 from lead_touch l, rng
     where l.created_time between rng.a and rng.b and l.first_touch is not null and l.first_touch <= l.created_time + interval '24 hours'
  union all select l.owner_id, l.created_time, 'untouched', 1 from lead_touch l, rng where l.created_time between rng.a and rng.b and l.first_touch is null
  union all select created_by_id, created_time, 'lcreated', 1 from leads, rng where created_time between rng.a and rng.b
  union all select modified_by_id, modified_time, 'lupd', 1 from leads, rng where modified_time between rng.a and rng.b
  union all select owner_id, created_time,
      case when call_type = 'Missed' then 'missed'
           when call_status = 'Cancelled' then 'cancelled'
           when coalesce(duration_sec,0) > 0 then 'made'
           when call_status in ('Scheduled','Overdue') then 'sched' else 'other' end, 1
     from calls, rng where created_time between rng.a and rng.b
  union all select owner_id, created_time, 'mins', coalesce(duration_sec,0)/60.0 from calls, rng
     where created_time between rng.a and rng.b and coalesce(call_type,'') <> 'Missed'
  union all select created_by_id, created_time, 'notes', 1 from notes, rng where created_time between rng.a and rng.b
  union all select created_by_id, created_time, 'tcreated', 1 from tasks, rng where created_time between rng.a and rng.b
  union all select owner_id, closed_time, 'tdone', 1 from tasks, rng where closed_time between rng.a and rng.b
  union all select created_by_id, created_time, 'dcreated', 1 from deals, rng where created_time between rng.a and rng.b
  union all select modified_by_id, modified_time, 'dupd', 1 from deals, rng where modified_time between rng.a and rng.b
),
agg as (
  select m.sid, (m.ts at time zone st.tz)::date d,
    sum(v) filter (where k='assigned')::int a1, sum(v) filter (where k='lcreated')::int a2,
    sum(v) filter (where k='c24')::int a3, sum(v) filter (where k='untouched')::int a4,
    sum(v) filter (where k='lupd')::int a5, sum(v) filter (where k='made')::int a6,
    round(coalesce(sum(v) filter (where k='mins'),0),1) a7, sum(v) filter (where k='sched')::int a8,
    sum(v) filter (where k='missed')::int a9, sum(v) filter (where k='cancelled')::int a10,
    sum(v) filter (where k='notes')::int a11, sum(v) filter (where k='tcreated')::int a12,
    sum(v) filter (where k='tdone')::int a13, sum(v) filter (where k='dcreated')::int a14,
    sum(v) filter (where k='dupd')::int a15
  from m join st on st.id = m.sid group by 1,2
),
ret as (
  select counselor_owner_id sid, date_confirmation d, count(*)::int n from deals
  where date_confirmation between p_from and p_to and initial_payment = 'Yes' group by 1,2
),
ev as (
  select e.sid, (e.ts at time zone st.tz)::date d, e.ts from user_events e join st on st.id = e.sid, rng
  where e.ts between rng.a and rng.b
),
ev2 as (
  select sid, d, ts, case when lag(ts) over w is null or ts - lag(ts) over w > interval '15 minutes' then 1 else 0 end ns
  from ev window w as (partition by sid, d order by ts)
),
ev3 as (select sid, d, ts, sum(ns) over (partition by sid, d order by ts) sess from ev2),
act as (
  select sid, d, round(sum(mins),0) mins, min(f) f, max(l) l from (
    select sid, d, sess, extract(epoch from max(ts)-min(ts))/60 + 5 mins, min(ts) f, max(ts) l from ev3 group by 1,2,3) s
  group by 1,2
),
keys as (select sid, d from agg union select sid, d from ret union select sid, d from act)
select k.sid, k.d,
  coalesce(a1,0), coalesce(a2,0), coalesce(a3,0), coalesce(a4,0), coalesce(a5,0), coalesce(a6,0), coalesce(a7,0),
  coalesce(a8,0), coalesce(a9,0), coalesce(a10,0), coalesce(a11,0), coalesce(a12,0), coalesce(a13,0),
  coalesce(a14,0), coalesce(a15,0), coalesce(ret.n,0), coalesce(act.mins,0), act.f, act.l
from keys k
left join agg on agg.sid=k.sid and agg.d=k.d
left join ret on ret.sid=k.sid and ret.d=k.d
left join act on act.sid=k.sid and act.d=k.d
where k.d between p_from and p_to and k.sid in (select id from staff);
$$;

-- what is pending right now, per user
create or replace function open_items()
returns table (staff_id text, overdue_tasks int, overdue_calls int, untouched_leads_24h int, open_tasks int)
language sql stable security invoker set search_path = public as $$
select s.id,
  (select count(*) from tasks t where t.owner_id=s.id and coalesce(t.status,'')<>'Completed' and t.due_date < (now() at time zone s.tz)::date)::int,
  (select count(*) from calls c where c.owner_id=s.id and c.call_status='Overdue')::int,
  (select count(*) from lead_touch l where l.owner_id=s.id and l.first_touch is null
      and l.created_time < now() - interval '24 hours' and l.created_time > now() - interval '30 days')::int,
  (select count(*) from tasks t where t.owner_id=s.id and coalesce(t.status,'')<>'Completed')::int
from staff s;
$$;

-- one user's timeline for a day (what they did, in order)
create or replace function user_timeline(p_staff text, p_day date)
returns table (ts timestamptz, kind text)
language sql stable security invoker set search_path = public as $$
select e.ts, e.kind from user_events e join staff s on s.id = e.sid
where e.sid = p_staff and (e.ts at time zone s.tz)::date = p_day order by e.ts;
$$;
