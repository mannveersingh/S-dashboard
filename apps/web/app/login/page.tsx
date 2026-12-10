"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

// Three ways in: Sign in with Zoho (/api/zoho-login, one click if already signed in to Zoho), a 6-digit code emailed
// from mannveer@surreyic.com through Zoho Mail (/api/login-code), or a password.
// The button in that email opens /login?e=<email>&c=<code> and signs in by itself.
// After signing in once, people stay signed in on that device (persistSession) until they press Sign out.
const ERR: Record<string, string> = {
  zoho_off: "Sign in with Zoho is not switched on yet. Please use an email code or your password.",
  not_allowed: "This Zoho account does not have access to the dashboard. Ask Mannveer to add you.",
  zoho_cancel: "Zoho sign-in was cancelled.",
  zoho_expired: "Zoho sign-in took too long. Please try again.",
  zoho_noemail: "Zoho did not share your email. Please use an email code.",
};

export default function Login() {
  const [mode, setMode] = useState<"code" | "password">("code");
  const [email, setEmail] = useState(""); const [pw, setPw] = useState(""); const [code, setCode] = useState("");
  const [sent, setSent] = useState(false); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState("");
  const router = useRouter();
  const e = () => email.trim().toLowerCase();

  const verify = async (em: string, c: string) => {
    setBusy(true); setMsg("Signing in…");
    let { error } = await supabase.auth.verifyOtp({ email: em, token: c.trim(), type: "email" });
    if (error) ({ error } = await supabase.auth.verifyOtp({ email: em, token: c.trim(), type: "magiclink" }));
    setBusy(false);
    if (error) return setMsg("This code is wrong or has expired. Ask for a new code.");
    router.replace("/");
  };

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const h = new URLSearchParams(window.location.hash.slice(1));
    const em = q.get("e"), c = q.get("c"), zh = h.get("zh"), err = q.get("err");
    if (em || c || zh || err) window.history.replaceState(null, "", "/login");
    // Back from "Sign in with Zoho"
    if (zh) {
      setMsg("Signing in with Zoho…"); setBusy(true);
      (async () => {
        let { error } = await supabase.auth.verifyOtp({ token_hash: zh, type: "magiclink" });
        if (error) ({ error } = await supabase.auth.verifyOtp({ token_hash: zh, type: "email" }));
        setBusy(false);
        if (error) return setMsg("Zoho sign-in did not finish. Please try again.");
        router.replace("/");
      })();
    }
    if (err) setMsg(ERR[err] ?? "Zoho sign-in did not work. Please try again or use an email code.");
    // Opened from the button in the code email
    if (em && c) { setEmail(em); setCode(c); setSent(true); verify(em, c); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sendCode = async () => {
    if (!e()) return setMsg("Type your email first.");
    setBusy(true); setMsg("Sending…");
    const r = await fetch("/api/login-code", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: e() }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setMsg(j.error || "Something went wrong. Please use your password.");
    setSent(true); setMsg("If this email has access, a 6-digit code is on its way. Check your inbox (and spam), then type the code or tap the button in the email.");
  };

  const passwordLogin = async () => {
    setBusy(true); setMsg("Signing in…");
    const { error } = await supabase.auth.signInWithPassword({ email: e(), password: pw });
    setBusy(false);
    if (error) return setMsg(error.message === "Invalid login credentials" ? "Wrong email or password." : error.message);
    router.replace("/");
  };
  const box = { width: "100%", margin: "6px 0" } as const;
  const pick = (m: "code" | "password") => { setMode(m); setMsg(""); setSent(false); setCode(""); };

  return (
    <div className="login"><div className="card">
      <img src="/logo.png" alt="Surrey Immigration" />
      <h2>Team dashboard</h2>
      <p className="sub">Boss and admin access only.</p>
      <button className="btn" style={{ width: "100%", marginTop: 10, background: "#fff", color: "#111827", border: "1px solid #E5E7EB" }}
        disabled={busy} onClick={() => { setBusy(true); setMsg("Opening Zoho…"); window.location.href = "/api/zoho-login"; }}>
        Sign in with Zoho
      </button>
      <p className="sub" style={{ textAlign: "center", margin: "10px 0 0", fontSize: 12 }}>or</p>
      <div className="seg" style={{ margin: "10px 0" }}>
        <button className={mode === "code" ? "on" : ""} onClick={() => pick("code")}>Email code</button>
        <button className={mode === "password" ? "on" : ""} onClick={() => pick("password")}>Password</button>
      </div>
      <input style={box} type="email" placeholder="you@surreyic.com" value={email} onChange={(x) => setEmail(x.target.value)}
        onKeyDown={(x) => x.key === "Enter" && mode === "code" && !sent && sendCode()} autoComplete="username" />
      {mode === "password" ? <>
        <input style={box} type="password" placeholder="Password" value={pw} onChange={(x) => setPw(x.target.value)}
          onKeyDown={(x) => x.key === "Enter" && passwordLogin()} autoComplete="current-password" />
        <button className="btn" style={{ marginTop: 6 }} disabled={busy} onClick={passwordLogin}>Sign in</button>
      </> : !sent ? <button className="btn" style={{ marginTop: 6 }} disabled={busy} onClick={sendCode}>Email me a sign-in code</button> : <>
        <input style={box} inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code" value={code}
          onChange={(x) => setCode(x.target.value)} onKeyDown={(x) => x.key === "Enter" && verify(e(), code)} />
        <button className="btn" disabled={busy} onClick={() => verify(e(), code)}>Sign in</button>
        <button className="sub" style={{ background: "none", border: 0, marginTop: 8, cursor: "pointer", textDecoration: "underline" }}
          disabled={busy} onClick={() => { setSent(false); setCode(""); setMsg(""); }}>Send a new code</button>
      </>}
      {msg && <p className="sub" style={{ marginTop: 10 }}>{msg}</p>}
      <p className="sub" style={{ marginTop: 14, fontSize: 12 }}>You stay signed in on this device until you sign out.</p>
    </div></div>
  );
}
