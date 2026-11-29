import { createClient } from "@supabase/supabase-js";

// Public URL + publishable key. Safe to ship: every table is admin-only (row level security).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://pjwuyoyaniobllmtulbh.supabase.co";
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "sb_publishable_IfguPVk0sB6tjyfJ9wYLlw_wItuy-N3";
export const supabase = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } });
