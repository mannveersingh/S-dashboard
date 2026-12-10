import { createClient } from "@supabase/supabase-js";

// SERVER ONLY (API routes). Uses the Vercel env var SUPABASE_SERVICE_ROLE_KEY – never import this from a page.
export const SITE = process.env.SITE_URL || "https://s-dashboard-ecru.vercel.app";
const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://pjwuyoyaniobllmtulbh.supabase.co";

export function adminClient(): any {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return key ? createClient(SB_URL, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
}

/** The `admins` row for this email (case-insensitive), or null. Only these people may sign in. */
export async function findAdmin(sb: any, email: string): Promise<{ email: string; name: string | null } | null> {
  const rows = ((await sb.from("admins").select("email,name")).data ?? []) as any[];
  return rows.find((a) => String(a.email).toLowerCase() === email.toLowerCase()) ?? null;
}

/** One-time sign-in token for an admin. Creates their login first if they have none (no password needed). */
export async function signInToken(sb: any, email: string): Promise<{ code: string; hash: string }> {
  let r = await sb.auth.admin.generateLink({ type: "magiclink", email });
  if (r.error) {
    await sb.auth.admin.createUser({ email, email_confirm: true });
    r = await sb.auth.admin.generateLink({ type: "magiclink", email });
  }
  const p = r.data?.properties;
  if (r.error || !p?.email_otp || !p?.hashed_token) throw new Error("Could not make a sign-in token: " + (r.error?.message ?? "empty"));
  return { code: p.email_otp, hash: p.hashed_token };
}
