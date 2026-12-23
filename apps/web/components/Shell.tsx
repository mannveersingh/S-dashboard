"use client";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { supabase } from "@/lib/supabase";
import AiChat from "./AiChat";
import { LayoutDashboard, Sparkles, Trophy, Users, PhoneCall, Scale, Wallet, GitCompare, Building2, UsersRound, Clock3, Mail, RefreshCw, Search, Menu, X, Target, Megaphone, Headphones } from "lucide-react";
const ICONS: Record<string, any> = { "/": LayoutDashboard, "/ai": Sparkles, "/leaderboard": Trophy, "/leads": Users, "/marketing": Megaphone, "/activity": PhoneCall, "/aircall": Headphones, "/cases": Scale,
  "/revenue": Wallet, "/compare": GitCompare, "/branches": Building2, "/targets": Target, "/filing-targets": Wallet, "/teams": UsersRound, "/attendance": Clock3, "/emails": Mail, "/sync": RefreshCw };

type Live = { tick: number; lastSync: string | null; connected: boolean };
const LiveCtx = createContext<Live>({ tick: 0, lastSync: null, connected: false });
export const useLive = () => useContext(LiveCtx);

export const NAV: [string, string, string][] = [
  ["/", "◉", "Overview"], ["/ai", "✦", "Ask AI"], ["/leaderboard", "🏆", "Leaderboard"], ["/leads", "👤", "Leads"], ["/marketing", "📣", "Marketing"],
  ["/activity", "📞", "Calls & tasks"], ["/aircall", "🎧", "Aircall"], ["/cases", "⚖️", "Cases & refusals"], ["/revenue", "💰", "Revenue"],
  ["/compare", "⇄", "Compare"], ["/branches", "🏢", "Branches"], ["/targets", "🎯", "Targets"], ["/filing-targets", "📁", "Filing targets"], ["/teams", "👥", "Teams & roles"],
  ["/attendance", "🕘", "Attendance"], ["/emails", "✉️", "Emails sent"], ["/sync", "⟳", "Sync status"],
];

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname(); const router = useRouter();
  const [state, setState] = useState<"loading" | "out" | "denied" | "ok">("loading");
  const [email, setEmail] = useState("");
  const [live, setLive] = useState<Live>({ tick: 0, lastSync: null, connected: false });
  const [pal, setPal] = useState(false); const [ai, setAi] = useState(false); const [menu, setMenu] = useState(false);
  useEffect(() => { setMenu(false); }, [path]);
  useEffect(() => { document.body.style.overflow = menu ? "hidden" : ""; }, [menu]);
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
    const poll = setInterval(bump, 120_000);
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPal((p) => !p); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "j") { e.preventDefault(); setAi((p) => !p); }
      if (e.key === "Escape") { setPal(false); setAi(false); setMenu(false); }
    };
    window.addEventListener("keydown", key);
    return () => { supabase.removeChannel(ch); clearInterval(poll); window.removeEventListener("keydown", key); };
  }, [state]);

  if (path === "/login") return <>{children}</>;
  if (state === "loading") return <div className="login"><div style={{ textAlign: "center" }}><div className="typing" style={{ justifyContent: "center" }}><i /><i /><i /></div><p className="sub">Loading dashboard…</p></div></div>;
  if (state === "out") return null;
  if (state === "denied") return (
    <div className="login"><div className="card">
      <h2>No access</h2><p className="sub">{email} is not on the boss/admin list. Ask Mannveer to add you.</p>
      <button className="btn" onClick={() => supabase.auth.signOut()}>Sign out</button>
    </div></div>);

  return (
    <LiveCtx.Provider value={live}>
      <header className="mbar">
        <button className="ib" aria-label="Open menu" onClick={() => setMenu(true)}><Menu size={20} /></button>
        <Link href="/" className="mbrand"><img src="/logo.png" alt="" /><b>{NAV.find(([h]) => h === path)?.[2] ?? "Surrey"}</b></Link>
        <button className="ib" aria-label="Search" onClick={() => setPal(true)}><Search size={19} /></button>
      </header>
      {menu && <div className="scrim" onClick={() => setMenu(false)} />}
      <div className="shell">
        <nav className={"side" + (menu ? " open" : "")}>
          <button className="ib side-x" aria-label="Close menu" onClick={() => setMenu(false)}><X size={20} /></button>
          <div className="brand"><img src="/logo.png" alt="" /><div><b>Surrey Immigration</b><span>Team performance</span></div></div>
          <div className="kbd" onClick={() => setPal(true)}><span style={{ display: "flex", gap: 7, alignItems: "center" }}><Search size={14} /> Search…</span><span>Ctrl K</span></div>
          {NAV.map(([h, , l]) => { const I = ICONS[h]; return <Link key={h} href={h} className={path === h ? "on" : ""}>
            {path === h && <motion.span layoutId="nav" className="nav-bg" transition={{ type: "spring", stiffness: 380, damping: 32 }} />}
            {I && <I size={17} strokeWidth={path === h ? 2.2 : 1.8} />}{l}</Link>; })}
          <div className="foot">{email}<br /><a href="#" style={{ padding: 0, display: "inline" }} onClick={(e) => { e.preventDefault(); supabase.auth.signOut(); }}>Sign out</a></div>
        </nav>
        <main className="main">{children}</main>
      </div>
      {path !== "/ai" && <motion.button className="ai-orb" onClick={() => setAi(!ai)} whileHover={{ scale: 1.08 }} whileTap={{ scale: 0.92 }} title="Ask Surrey AI (Ctrl J)"><span><Sparkles size={13} /></span></motion.button>}
      <AnimatePresence>{ai && path !== "/ai" && <motion.div className="ai-panel" initial={{ opacity: 0, y: 30, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 30, scale: 0.95 }} transition={{ type: "spring", stiffness: 300, damping: 28 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "14px 16px", borderBottom: "1px solid var(--line)" }}>
          <b style={{ display: "flex", gap: 8, alignItems: "center" }}><Sparkles size={16} color="#c8102e" /> Surrey AI</b><span><Link href="/ai" className="sub" onClick={() => setAi(false)}>Full screen ↗</Link> <button className="btn ghost" onClick={() => setAi(false)}>✕</button></span></div>
        <AiChat context={`page ${path}`} /></motion.div>}</AnimatePresence>
      <AnimatePresence>{pal && <Palette onClose={() => setPal(false)} go={(h) => { setPal(false); router.push(h); }} />}</AnimatePresence>
    </LiveCtx.Provider>
  );
}

function Palette({ onClose, go }: { onClose: () => void; go: (h: string) => void }) {
  const [q, setQ] = useState(""); const [i, setI] = useState(0); const [people, setPeople] = useState<{ id: string; full_name: string; team: string }[]>([]);
  useEffect(() => { supabase.from("staff").select("id,full_name,team").eq("status", "active").order("full_name").then(({ data }) => setPeople((data ?? []) as any)); }, []);
  const items = useMemo(() => {
    const s = q.toLowerCase();
    const pages = NAV.map(([h, ic, l]) => ({ h, label: `${ic}  ${l}`, hint: "page" }));
    const ppl = people.map((p) => ({ h: `/user?id=${p.id}`, label: `👤  ${p.full_name}`, hint: p.team }));
    const ask = s ? [{ h: `/ai?q=${encodeURIComponent(q)}`, label: `✦  Ask AI: “${q}”`, hint: "AI" }] : [];
    return [...[...pages, ...ppl].filter((x) => x.label.toLowerCase().includes(s)), ...ask].slice(0, 12);
  }, [q, people]);
  return (
    <motion.div className="overlay" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div className="palette" onClick={(e) => e.stopPropagation()} initial={{ y: -20, scale: 0.97 }} animate={{ y: 0, scale: 1 }} exit={{ y: -20, scale: 0.97 }}>
        <input autoFocus placeholder="Jump to a page or person, or ask the AI…" value={q} onChange={(e) => { setQ(e.target.value); setI(0); }}
          onKeyDown={(e) => { if (e.key === "ArrowDown") setI((x) => Math.min(x + 1, items.length - 1)); if (e.key === "ArrowUp") setI((x) => Math.max(x - 1, 0)); if (e.key === "Enter" && items[i]) go(items[i].h); }} />
        <div style={{ maxHeight: 420, overflow: "auto", padding: "6px 0" }}>{items.map((x, k) =>
          <div key={x.h} className={"item" + (k === i ? " on" : "")} onMouseEnter={() => setI(k)} onClick={() => go(x.h)}><span>{x.label}</span><span className="sub">{x.hint}</span></div>)}</div>
      </motion.div>
    </motion.div>);
}

export function LiveBadge() {
  const { connected, lastSync } = useLive();
  const ago = lastSync ? Math.round((Date.now() - new Date(lastSync).getTime()) / 60000) : null;
  return <span className="live"><i className={"dot" + (connected ? "" : " off")} />{connected ? "Live" : "Connecting"}
    {ago !== null && <span className="muted">· synced {ago < 1 ? "just now" : `${ago} min ago`}</span>}</span>;
}
