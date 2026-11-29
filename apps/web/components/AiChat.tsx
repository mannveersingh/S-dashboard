"use client";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { supabase } from "@/lib/supabase";

type Msg = { role: "user" | "assistant"; content: string; steps?: { why: string; sql: string; rows: number; error?: string }[] };
export const SUGGEST = [
  "Who was the best counselor this week and why?",
  "Which counselors have leads not contacted within 24 hours today?",
  "Show refusal rate by counselor (all time)",
  "How many cases are on hold and what are the main reasons?",
  "Money booked vs collected this month, by currency",
  "Compare Ludhiana vs Karnal vs Surrey this month",
  "Who checked in but did no CRM work yesterday?",
  "Which lead sources bring the most retained clients?",
];
const KEY = "surrey-ai-chat";

export default function AiChat({ context, big }: { context?: string; big?: boolean }) {
  const [msgs, setMsgs] = useState<Msg[]>([]); const [q, setQ] = useState(""); const [busy, setBusy] = useState(false);
  const [showSql, setShowSql] = useState(false); const end = useRef<HTMLDivElement>(null);
  useEffect(() => { try { const s = sessionStorage.getItem(KEY); if (s) setMsgs(JSON.parse(s)); } catch { /* */ } }, []);
  useEffect(() => { try { sessionStorage.setItem(KEY, JSON.stringify(msgs.slice(-30))); } catch { /* */ } end.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs, busy]);
  const ask = async (text: string) => {
    const t = text.trim(); if (!t || busy) return;
    const next = [...msgs, { role: "user" as const, content: t }]; setMsgs(next); setQ(""); setBusy(true);
    try {
      const call = supabase.functions.invoke("ai-chat", { body: { messages: next.map(({ role, content }) => ({ role, content })), context } });
      const timeout = new Promise<any>((res) => setTimeout(() => res({ data: { error: "The AI took too long. Please ask again (shorter questions answer faster)." } }), 140_000));
      const { data, error } = await Promise.race([call, timeout]);
      let ans = data?.answer, err = data?.error;
      if (error) { try { const j = await (error as any).context?.json(); err = j?.error ?? error.message; } catch { err = error.message; } }
      setMsgs([...next, { role: "assistant", content: err ? `⚠️ ${err}` : (ans || "…"), steps: data?.steps }]);
    } catch (e: any) { setMsgs([...next, { role: "assistant", content: `⚠️ ${e.message ?? e}` }]); }
    setBusy(false);
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
      <div className="chat">
        {!msgs.length && <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} style={{ textAlign: "center", padding: big ? "30px 10px" : "10px 4px" }}>
          <div style={{ width: big ? 52 : 42, height: big ? 52 : 42, margin: "0 auto", borderRadius: 14, background: "#fdf1f3", color: "#c8102e", display: "grid", placeItems: "center", fontSize: big ? 24 : 20 }}>✦</div>
          <h2 style={{ fontSize: big ? 22 : 17, marginTop: 6 }}>Ask Surrey AI anything</h2>
          <p className="sub" style={{ marginBottom: 16 }}>It reads your live CRM data — leads, calls, tasks, cases, money, attendance — and answers in seconds.</p>
          <div className="chips" style={{ justifyContent: "center" }}>{SUGGEST.slice(0, big ? 8 : 5).map((s) => <span key={s} className="chip" onClick={() => ask(s)}>{s}</span>)}</div>
        </motion.div>}
        <AnimatePresence initial={false}>{msgs.map((m, i) => (
          <motion.div key={i} initial={{ opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.3 }} className={"msg " + (m.role === "user" ? "user" : "ai")}>
            {m.role === "user" ? m.content : <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>}
            {m.steps?.length ? <div className="steps">
              <span style={{ cursor: "pointer" }} onClick={() => setShowSql(!showSql)}>⚡ checked {m.steps.length} data quer{m.steps.length > 1 ? "ies" : "y"} {showSql ? "▾" : "▸"}</span>
              {showSql && m.steps.map((s, j) => <div key={j} style={{ marginTop: 6 }}>• {s.why || "query"} — {s.error ? <span className="bad">{s.error}</span> : `${s.rows} rows`}<pre style={{ whiteSpace: "pre-wrap", margin: "4px 0 0", opacity: 0.7 }}>{s.sql}</pre></div>)}
            </div> : null}
          </motion.div>))}</AnimatePresence>
        {busy && <div className="msg ai"><div className="typing"><i /><i /><i /></div><div className="sub">Reading your CRM data…</div></div>}
        <div ref={end} />
      </div>
      <form className="composer" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
        <input placeholder="Ask about any person, branch, lead, case or money…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus={big} />
        <button className="btn" style={{ width: "auto" }} disabled={busy || !q.trim()}>Ask</button>
        {msgs.length > 0 && <button type="button" className="btn ghost" onClick={() => setMsgs([])} title="New chat">↺</button>}
      </form>
    </div>);
}
