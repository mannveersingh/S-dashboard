"use client";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { LiveBadge, useLive } from "@/components/Shell";
import { supabase } from "@/lib/supabase";

export default function Page() { return <Suspense fallback={<div className="empty">Loading…</div>}><Emails /></Suspense>; }
function Emails() {
  const q = useSearchParams(); const router = useRouter(); const { tick } = useLive();
  const [rows, setRows] = useState<any[]>([]); const [kind, setKind] = useState(""); const [sel, setSel] = useState<any>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => { supabase.from("staff").select("id,full_name").then(({ data }) => setNames(Object.fromEntries((data ?? []).map((s: any) => [s.id, s.full_name])))); }, []);
  useEffect(() => { let x = supabase.from("email_log").select("id,sent_at,kind,staff_id,to_addr,cc_addr,subject,test_mode").order("sent_at", { ascending: false }).limit(300);
    if (kind) x = x.eq("kind", kind); else x = x.neq("kind", "copy"); x.then(({ data }) => setRows(data ?? [])); }, [kind, tick]);
  const id = q.get("id");
  useEffect(() => { if (id) supabase.from("email_log").select("*").eq("id", id).single().then(({ data }) => { setSel(data); if (window.innerWidth < 1280) setTimeout(() => document.getElementById("email-preview")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60); }); else setSel(null); }, [id]);
  return (<>
    <div className="top"><div><h1>Emails sent</h1><div className="sub">Every report the system sends is saved here with its full design</div></div><LiveBadge /></div>
    <div className="filters"><select value={kind} onChange={(e) => setKind(e.target.value)}><option value="">All types</option><option value="copy">Copies to Mannveer</option>
      {["staff_daily", "target", "reminder_3pm", "branch", "boss", "preview"].map((k) => <option key={k}>{k}</option>)}</select></div>
    <div className="grid c2">
      <div className="card tbl"><table className="etable"><thead><tr><th className="l">Sent</th><th className="l">To</th><th className="l">Subject</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id} onClick={() => router.push(`/emails?id=${r.id}`)} style={{ cursor: "pointer" }}>
          <td className="l">{new Date(r.sent_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
          <td className="l">{names[r.staff_id] ?? r.to_addr}{r.test_mode && <span className="pill amber" style={{ marginLeft: 6 }}>test</span>}</td>
          <td className="l" style={{ whiteSpace: "normal" }}>{r.subject}</td></tr>)}</tbody></table>
        {!rows.length && <div className="empty">No emails logged yet. They appear here once the report runs write to the dashboard.</div>}</div>
      <div className="card" id="email-preview" style={{ scrollMarginTop: 70 }}>{sel ? <><h2>{sel.subject}</h2><div className="sub">To {sel.to_addr}{sel.cc_addr ? ` · CC ${sel.cc_addr}` : ""}</div>
        <iframe className="preview" sandbox="" srcDoc={sel.html ?? "<p>No HTML saved</p>"} /></> : <div className="empty">Pick an email to see it</div>}</div>
    </div>
  </>);
}
