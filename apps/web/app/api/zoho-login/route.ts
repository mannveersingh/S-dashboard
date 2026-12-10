import { NextResponse } from "next/server";
import { SITE } from "@/lib/serverAuth";

// "Sign in with Zoho" step 1: send the person to Zoho's login (OpenID Connect).
// If they are already signed in to Zoho, Zoho sends them straight back – one click.
// Needs Vercel env vars ZOHO_LOGIN_CLIENT_ID + ZOHO_LOGIN_CLIENT_SECRET (api-console.zoho.in → Server-based Application,
// redirect URI = SITE + /api/zoho-login/callback). This is a separate client from the CRM sync one.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const id = process.env.ZOHO_LOGIN_CLIENT_ID;
  if (!id || !process.env.ZOHO_LOGIN_CLIENT_SECRET || !process.env.SUPABASE_SERVICE_ROLE_KEY)
    return NextResponse.redirect(`${SITE}/login?err=zoho_off`);
  const state = crypto.randomUUID();
  const u = new URL("https://accounts.zoho.in/oauth/v2/auth");
  u.search = new URLSearchParams({
    client_id: id, response_type: "code", scope: "openid email profile", access_type: "online",
    redirect_uri: `${SITE}/api/zoho-login/callback`, state,
  }).toString();
  const res = NextResponse.redirect(u.toString());
  res.cookies.set("zl_state", state, { httpOnly: true, secure: true, sameSite: "lax", path: "/api/zoho-login", maxAge: 600 });
  return res;
}
