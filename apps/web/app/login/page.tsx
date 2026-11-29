"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

// Password login = no email sent, no limit. Email link/code is the backup (Supabase sends max ~2/hour on the free mailer).
export default function Login() {
  const [mode, setMode] = useState<"password" | "link">("password");
  const [email, setEmail] = useState(""); const [pw, setPw] = useState(""); const [code, setCode] = useState("");
  const [sent, setSent] = useState(false); const [msg, setMsg] = useState(""); const router = useRouter();
  const e = () => email.trim().toLowerCase();

  const passwordLogin = async () => {
    setMsg("Signing in…");
    const { error } = await supabase.auth.signInWithPassword({ email: e(), password: pw });
    if (error) return setMsg(error.message === "Invalid login credentials" ? "Wrong email or password." : error.message);
    router.replace("/");
  };
  const sendLink = async () => {
    setMsg("Sending…");
    const { error } = await supabase.auth.signInWithOtp({ email: e(), options: { emailRedirectTo: window.location.origin, shouldCreateUser: false } });
    if (error) return setMsg(error.message.includes("rate limit") ? "Too many emails this hour. Use password login instead." : error.message);
    setSent(true); setMsg("Check your email. Click the link, or type the 6-digit code here.");
  };
  const verify = async () => {
    const { error } = await supabase.auth.verifyOtp({ email: e(), token: code.trim(), type: "email" });
    if (error) return setMsg(error.message);
    router.replace("/");
  };
  const box = { width: "100%", margin: "6px 0" } as const;

  return (
    <div className="login"><div className="card">
      <img src="/logo.png" alt="Surrey Immigration" />
      <h2>Team dashboard</h2>
      <p className="sub">Boss and admin access only.</p>
      <div className="seg" style={{ margin: "10px 0" }}>
        <button className={mode === "password" ? "on" : ""} onClick={() => { setMode("password"); setMsg(""); }}>Password</button>
        <button className={mode === "link" ? "on" : ""} onClick={() => { setMode("link"); setMsg(""); }}>Email link</button>
      </div>
      <input style={box} type="email" placeholder="you@surreyic.com" value={email} onChange={(x) => setEmail(x.target.value)} autoComplete="username" />
      {mode === "password" ? <>
        <input style={box} type="password" placeholder="Password" value={pw} onChange={(x) => setPw(x.target.value)}
          onKeyDown={(x) => x.key === "Enter" && passwordLogin()} autoComplete="current-password" />
        <button className="btn" style={{ marginTop: 6 }} onClick={passwordLogin}>Sign in</button>
      </> : !sent ? <button className="btn" style={{ marginTop: 6 }} onClick={sendLink}>Email me a sign-in link</button> : <>
        <input style={box} inputMode="numeric" placeholder="6-digit code" value={code} onChange={(x) => setCode(x.target.value)} onKeyDown={(x) => x.key === "Enter" && verify()} />
        <button className="btn" onClick={verify}>Sign in</button>
      </>}
      {msg && <p className="sub" style={{ marginTop: 10 }}>{msg}</p>}
    </div></div>
  );
}
