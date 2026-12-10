-- Warning badges in the dashboard = the warning levels the email system uses.
-- The emails (Claude.ai runs and the GitHub backup in surrey-email-assets) keep levels in
-- worker_state 'strike_log.json' ({staff_id: {level, ...}}). Before this, staff.warning_level was
-- never updated after it was first filled, so the dashboard showed old warnings (found 10 Dec 2026:
-- Manisha shown Warning 1 but level 0; Payal level 1 but no badge).
create or replace function sync_warning_levels() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.name = 'strike_log.json' then
    update staff s
       set warning_level = coalesce((new.data -> s.id ->> 'level')::int, 0)
     where new.data ? s.id
       and s.warning_level is distinct from coalesce((new.data -> s.id ->> 'level')::int, 0);
  end if;
  return new;
end $$;

drop trigger if exists worker_state_warning_levels on worker_state;
create trigger worker_state_warning_levels after insert or update on worker_state
  for each row execute function sync_warning_levels();

-- bring the dashboard up to date now
update staff s
   set warning_level = coalesce((w.data -> s.id ->> 'level')::int, 0)
  from worker_state w
 where w.name = 'strike_log.json' and w.data ? s.id;
