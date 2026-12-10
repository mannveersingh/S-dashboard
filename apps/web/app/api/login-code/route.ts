import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

// Email sign-in code, sent from mannveer@surreyic.com through Zoho Mail (not Supabase's free mailer:
// that one is limited to ~2 emails an hour and often never reaches Zoho inboxes).
// Only emails in the `admins` table get a code. A person in `admins` with no login yet gets one created here,
// so adding someone = one row in `admins`. Needs the Vercel env var SUPABASE_SERVICE_ROLE_KEY (server only).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://pjwuyoyaniobllmtulbh.supabase.co";
const SITE = process.env.SITE_URL || "https://s-dashboard-ecru.vercel.app";
const MAIL = "https://mail.zoho.in/api/accounts/4729951000000002002/messages";
const FROM = "mannveer@surreyic.com";
const recent = new Map<string, number>();   // one code per email per minute (per server instance)

type Sb = any;   // untyped Supabase client (no generated DB types in this project)

// Same cached Zoho access token as the zoho-sync function (app_secrets), so we stay under Zoho's token limits.
async function zohoToken(sb: Sb) {
  const s = Object.fromEntries((((await sb.from("app_secrets").select("name,value")).data ?? []) as any[]).map((r) => [r.name, r.value]));
  if (s.zoho_access_token && Date.now() < Number(s.zoho_access_expires ?? 0) - 120_000) return s.zoho_access_token as string;
  const u = new URL("https://accounts.zoho.in/oauth/v2/token");
  u.search = new URLSearchParams({ refresh_token: s.zoho_refresh_token, client_id: s.zoho_client_id, client_secret: s.zoho_client_secret, grant_type: "refresh_token" }).toString();
  const j = await (await fetch(u, { method: "POST" })).json();
  if (!j.access_token) throw new Error("Zoho auth failed");
  const expires = Date.now() + (j.expires_in ?? 3600) * 1000;
  await sb.from("app_secrets").upsert([{ name: "zoho_access_token", value: j.access_token }, { name: "zoho_access_expires", value: String(expires) }] as any);
  return j.access_token as string;
}

async function makeCode(sb: Sb, email: string) {
  let r = await sb.auth.admin.generateLink({ type: "magiclink", email });
  if (r.error) {   // no login yet for this admin -> create it (no password needed), then try again
    await sb.auth.admin.createUser({ email, email_confirm: true });
    r = await sb.auth.admin.generateLink({ type: "magiclink", email });
  }
  const code = r.data?.properties?.email_otp;
  if (r.error || !code) throw new Error("Could not make a code: " + (r.error?.message ?? "no code"));
  return code;
}

const html = (name: string, code: string, link: string) => `
<div style="font-family:Arial,Helvetica,sans-serif;max-width:460px;margin:0 auto;padding:24px;color:#111827">
  <h2 style="margin:0 0 12px;font-size:18px">Surrey team dashboard</h2>
  <p style="margin:0 0 16px;font-size:14px">Hi ${name}, here is your sign-in code:</p>
  <div style="font-size:32px;font-weight:700;letter-spacing:8px;margin:0 0 20px">${code}</div>
  <a href="${link}" style="display:inline-block;background:#C8102E;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600;font-size:14px">Sign in to the dashboard</a>
  <p style="margin:20px 0 0;font-size:12px;color:#6B7280">The code works once and expires soon. If you did not ask for it, ignore this email.</p>
</div>`;

export async function POST(req: Request) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return NextResponse.json({ error: "Email sign-in is not switched on yet. Please use your password." }, { status: 503 });
  const body = await req.json().catch(() => ({}));
  const email = String(body?.email ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return NextResponse.json({ error: "Type your full email address." }, { status: 400 });
  if (Date.now() - (recent.get(email) ?? 0) < 60_000) return NextResponse.json({ error: "A code was just sent. Check your email, or wait one minute." }, { status: 429 });
  recent.set(email, Date.now());

  const sb = createClient(SB_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const admins = (((await sb.from("admins").select("email,name")).data ?? []) as any[]);
  const me = admins.find((a) => String(a.email).toLowerCase() === email);
  if (!me) return NextResponse.json({ ok: true });   // same answer for everyone: never reveals who has access

  try {
    const code = await makeCode(sb, email);
    const link = `${SITE}/login?e=${encodeURIComponent(email)}&c=${code}`;
    const first = String(me.name || "").split(" ")[0] || "there";
    const r = await fetch(MAIL, {
      method: "POST",
      headers: { Authorization: `Zoho-oauthtoken ${await zohoToken(sb)}`, "Content-Type": "application/json" },
      body: JSON.stringify({ fromAddress: FROM, toAddress: email, subject: `Your Surrey dashboard sign-in code: ${code}`, content: html(first, code, link), mailFormat: "html" }),
    });
    if (!r.ok) throw new Error(`Zoho Mail ${r.status}`);
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    console.error("login-code:", e?.message);   // Vercel logs only; never the code
    recent.delete(email);
    return NextResponse.json({ error: "The email could not be sent. Please use your password." }, { status: 502 });
  }
}
