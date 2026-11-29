"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function Login() {
  const [email, setEmail] = useState(""); const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email"); const [msg, setMsg] = useState(""); const router = useRouter();
  const send = async () => {
    setMsg("Sending…");
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { emailRedirectTo: window.location.origin } });
    if (error) return setMsg(error.message);
    setStep("code"); setMsg("Check your email. Click the link, or type the 6-digit code here.");
  };
  const verify = async () => {
    const { error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: "email" });
    if (error) return setMsg(error.message);
    router.replace("/");
  };
  return (
    <div className="login"><div className="card">
      <img src="/logo.png" alt="Surrey Immigration" />
      <h2>Team dashboard</h2>
      <p className="sub">Boss and admin access only.</p>
      {step === "email" ? <>
        <input style={{ width: "100%", margin: "10px 0" }} type="email" placeholder="you@surreyic.com" value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} />
        <button className="btn" onClick={send}>Email me a sign-in link</button>
      </> : <>
        <input style={{ width: "100%", margin: "10px 0" }} inputMode="numeric" placeholder="6-digit code" value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === "Enter" && verify()} />
        <button className="btn" onClick={verify}>Sign in</button>
      </>}
      {msg && <p className="sub" style={{ marginTop: 10 }}>{msg}</p>}
    </div></div>
  );
}
