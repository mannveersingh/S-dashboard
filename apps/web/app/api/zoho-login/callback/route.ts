import { NextRequest, NextResponse } from "next/server";
import { adminClient, findAdmin, signInToken, SITE } from "@/lib/serverAuth";

// "Sign in with Zoho" step 2: Zoho sends the person back here with a one-time code.
// We swap it (server to server, over HTTPS) for an ID token, read the Zoho email, check it is in `admins`,
// then hand the browser a one-time Supabase sign-in token in the URL #fragment (never sent to any server).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Zoho data centres – the token request must go to the person's own one (multi-DC)
const ZOHO_ACCOUNTS = /^https:\/\/accounts\.zoho\.(com|in|eu|com\.au|jp|ca|sa|uk|com\.cn)$/;

function fail(why: string) {
  const res = NextResponse.redirect(`${SITE}/login?err=${why}`);
  res.cookies.delete({ name: "zl_state", path: "/api/zoho-login" });
  return res;
}

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const state = req.cookies.get("zl_state")?.value;
  if (q.get("error")) return fail("zoho_cancel");
  if (!state || state !== q.get("state") || !q.get("code")) return fail("zoho_expired");

  const id = process.env.ZOHO_LOGIN_CLIENT_ID!, secret = process.env.ZOHO_LOGIN_CLIENT_SECRET!;
  const sb = adminClient();
  if (!id || !secret || !sb) return fail("zoho_off");

  try {
    const srv = q.get("accounts-server") ?? "";
    const tokenUrl = new URL(`${ZOHO_ACCOUNTS.test(srv) ? srv : "https://accounts.zoho.in"}/oauth/v2/token`);
    tokenUrl.search = new URLSearchParams({
      code: q.get("code")!, client_id: id, client_secret: secret, grant_type: "authorization_code",
      redirect_uri: `${SITE}/api/zoho-login/callback`,
    }).toString();
    const j = await (await fetch(tokenUrl, { method: "POST" })).json();
    if (!j.id_token) throw new Error("no id_token: " + String(j.error ?? "unknown"));

    // The ID token came straight from Zoho over HTTPS, so its claims can be trusted after these checks.
    const claims = JSON.parse(Buffer.from(String(j.id_token).split(".")[1], "base64url").toString("utf8"));
    const iss = String(claims.iss ?? "").replace(/^https:\/\//, "");
    if (claims.aud !== id || !/^accounts\.zoho\.[a-z.]+$/.test(iss) || Number(claims.exp) * 1000 < Date.now())
      throw new Error("ID token check failed");
    const email = String(claims.email ?? "").trim().toLowerCase();
    if (!email || claims.email_verified === false) return fail("zoho_noemail");

    if (!(await findAdmin(sb, email))) return fail("not_allowed");
    const { hash } = await signInToken(sb, email);
    const res = NextResponse.redirect(`${SITE}/login#zh=${encodeURIComponent(hash)}`);
    res.cookies.delete({ name: "zl_state", path: "/api/zoho-login" });
    return res;
  } catch (e: any) {
    console.error("zoho-login:", e?.message);   // Vercel logs only
    return fail("zoho_failed");
  }
}
