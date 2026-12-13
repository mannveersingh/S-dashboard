-- 14 Dec 2026: nobody outside may call these through the public API (they only run as a trigger / inside policies)
revoke execute on function public.sync_warning_levels() from public, anon, authenticated;
