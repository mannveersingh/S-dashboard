"use client";
import { useEffect, useState } from "react";
import { LiveBadge, useLive } from "@/components/Shell";
import { supabase } from "@/lib/supabase";

export default function Sync() {
  const { tick } = useLive(); const [runs, setRuns] = useState<any[]>([]); const [state, setState] = useState<any[]>([]); const [air, setAir] = useState<any[]>([]); const [counts, setCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    supabase.from("sync_runs").select("*").order("id", { ascending: false }).limit(50).then(({ data }) => setRuns(data ?? []));
    supabase.from("aircall_sync_runs").select("*").order("id", { ascending: false }).limit(20).then(({ data }) => setAir(data ?? []));
    supabase.from("sync_state").select("*").order("module").then(({ data }) => setState(data ?? []));
    Promise.all(["staff", "leads", "calls", "tasks", "notes", "deals", "attendance", "email_log"].map(async (t) =>
      [t, (await supabase.from(t).select("*", { count: "exact", head: true })).count ?? 0] as const)).then((r) => setCounts(Object.fromEntries(r)));
  }, [tick]);
  const f = (s: string | null) => s ? new Date(s).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "–";
  return (<>
    <div className="top"><div><h1>Sync status</h1><div className="sub">Zoho → dashboard copy. Runs automatically every 10 minutes inside the database (plus an hourly GitHub backup).</div></div><LiveBadge /></div>
    <div className="grid k6" style={{ marginBottom: 14 }}>{Object.entries(counts).map(([k, v]) => <div key={k} className="card kpi"><div className="l">{k}</div><div className="v">{v.toLocaleString()}</div></div>)}</div>
    <div className="grid c2">
      <div className="card"><h2>Per module</h2><table><thead><tr><th className="l">Module</th><th>Last run</th><th>Rows</th><th className="l">Error</th></tr></thead>
        <tbody>{state.map((s) => <tr key={s.module}><td className="l">{s.module}</td><td>{f(s.last_run)}</td><td>{s.last_rows ?? "–"}</td><td className="l bad" style={{ whiteSpace: "normal" }}>{s.last_error ?? ""}</td></tr>)}</tbody></table>
        {!state.length && <div className="empty">No sync yet. Add the GitHub secrets, then run the “Zoho sync” action once.</div>}</div>
      <div className="card tbl"><h2>Recent runs</h2><table><thead><tr><th className="l">Started</th><th className="l">Source</th><th>OK</th><th className="l">Rows / error</th></tr></thead>
        <tbody>{runs.map((r) => <tr key={r.id}><td className="l">{f(r.started_at)}</td><td className="l">{r.source}</td>
          <td>{r.ok === null ? "…" : r.ok ? <span className="pill green">ok</span> : <span className="pill red">error</span>}</td>
          <td className="l" style={{ whiteSpace: "normal", fontSize: 12 }}>{r.error ?? (r.rows ? Object.entries(r.rows).map(([k, v]) => `${k} ${v}`).join(" · ") : "")}</td></tr>)}</tbody></table></div>
    </div>
    <div className="card tbl" style={{ marginTop: 14 }}><h2>Aircall copy (separate, every 10 minutes)</h2><table><thead><tr><th className="l">Started</th><th>OK</th><th className="l">Rows / error</th></tr></thead>
      <tbody>{air.map((r) => <tr key={r.id}><td className="l">{f(r.started_at)}</td><td>{r.ok === null ? "…" : r.ok ? <span className="pill green">ok</span> : <span className="pill red">error</span>}</td>
        <td className="l" style={{ whiteSpace: "normal", fontSize: 12 }}>{[r.error, r.rows && Object.entries(r.rows).map(([k, v]) => `${k} ${v}`).join(" · "), r.rows?.storage_full && "Audio storage is 80% full: new recordings play from Aircall"].filter(Boolean).join(" — ")}</td></tr>)}</tbody></table>
      {!air.length && <div className="empty">No Aircall copy yet.</div>}</div>
  </>);
}
