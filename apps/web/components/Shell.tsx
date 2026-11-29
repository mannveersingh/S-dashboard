"use client";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

type Live = { tick: number; lastSync: string | null; connected: boolean };
const LiveCtx = createContext<Live>({ tick: 0, lastSync: null, connected: false });
export const useLive = () => useContext(LiveCtx);

const NAV = [
  ["/", "📊 Overview"], ["/leaderboard", "🏆 Leaderboard"], ["/leads", "👤 Leads"], ["/activity", "📞 Calls & tasks"],
  ["/compare", "⚖️ Compare"], ["/branches", "🏢 Branches"], ["/teams", "👥 Teams & roles"],
  ["/attendance", "🕘 Attendance"], ["/emails", "✉️ Emails sent"], ["/sync", "🔄 Sync status"],
];

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname(); const router = useRouter();
  const [state, setState] = useState<"loading" | "out" | "denied" | "ok">("loading");
  const [email, setEmail] = useState("");
  const [live, setLive] = useState<Live>({ tick: 0, lastSync: null, connected: false });
  const t = useRef<any>(null);

  useEffect(() => {
    const check = async () => {
      const { data } = await supabase.auth.getSession();
      const s = data.session;
      if (!s) { setState("out"); if (path !== "/login") router.replace("/login"); return; }
      setEmail(s.user.email ?? "");
      const { data: a } = await supabase.from("admins").select("email").limit(1);
      setState(a && a.length ? "ok" : "denied");
    };
    check();
    const { data: sub } = supabase.auth.onAuthStateChange(() => check());
    return () => sub.subscription.unsubscribe();
  }, [path, router]);

  useEffect(() => {
    if (state !== "ok") return;
    const bump = () => { clearTimeout(t.current); t.current = setTimeout(() => setLive((l) => ({ ...l, tick: l.tick + 1 })), 1500); };
    const loadSync = async () => {
      const { data } = await supabase.from("sync_runs").select("finished_at").eq("ok", true).order("id", { ascending: false }).limit(1);
      setLive((l) => ({ ...l, lastSync: data?.[0]?.finished_at ?? null }));
    };
    loadSync();
    const ch = supabase.channel("live")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "live_events" }, bump)
      .on("postgres_changes", { event: "*", schema: "public", table: "sync_runs" }, () => { loadSync(); bump(); })
      .subscribe((st) => setLive((l) => ({ ...l, connected: st === "SUBSCRIBED" })));
    const poll = setInterval(bump, 120_000); // safety refresh every 2 min
    return () => { supabase.removeChannel(ch); clearInterval(poll); };
  }, [state]);

  if (path === "/login") return <>{children}</>;
  if (state === "loading") return <div className="empty">Loading…</div>;
  if (state === "out") return null;
  if (state === "denied") return (
    <div className="login"><div className="card">
      <h2>No access</h2><p className="sub">{email} is not on the boss/admin list. Ask Mannveer to add you.</p>
      <button className="btn" onClick={() => supabase.auth.signOut()}>Sign out</button>
    </div></div>);

  return (
    <LiveCtx.Provider value={live}>
      <div className="shell">
        <nav className="side">
          <div className="brand"><img src="/logo.png" alt="" /><div><b>Surrey Immigration</b><span>Team dashboard</span></div></div>
          {NAV.map(([h, l]) => <Link key={h} href={h} className={path === h ? "on" : ""}>{l}</Link>)}
          <div className="foot">{email}<br /><a href="#" onClick={(e) => { e.preventDefault(); supabase.auth.signOut(); }}>Sign out</a></div>
        </nav>
        <main className="main">{children}</main>
      </div>
    </LiveCtx.Provider>
  );
}

export function LiveBadge() {
  const { connected, lastSync } = useLive();
  const ago = lastSync ? Math.round((Date.now() - new Date(lastSync).getTime()) / 60000) : null;
  return <span className="live"><i className={"dot" + (connected ? "" : " off")} />{connected ? "Live" : "Connecting"}
    {ago !== null && <span className="muted">· full sync {ago < 1 ? "just now" : `${ago} min ago`}</span>}</span>;
}
