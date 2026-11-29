"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { LiveBadge, useLive } from "@/components/Shell";
import { supabase } from "@/lib/supabase";
import { BRANCH_NAME, PERIODS, PeriodKey, Staff, ZOHO, downloadCsv, fetchAll, loadStaff, mins, periodRange, today, when } from "@/lib/data";

type Kind = "calls" | "tasks";
export default function Activity() {
  const { tick } = useLive();
  const [staff, setStaff] = useState<Staff[]>([]); const [kind, setKind] = useState<Kind>("calls");
  const [period, setPeriod] = useState<PeriodKey>("today"); const [custom, setCustom] = useState({ from: today(), to: today() });
  const [who, setWho] = useState(""); const [branch, setBranch] = useState(""); const [status, setStatus] = useState("");
  const [rows, setRows] = useState<any[]>([]); const [leads, setLeads] = useState<Record<string, any>>({}); const [loading, setLoading] = useState(false);
  useEffect(() => { loadStaff().then(setStaff); }, []);
  const names = useMemo(() => Object.fromEntries(staff.map((s) => [s.id, s.full_name])), [staff]);
  const r = periodRange(period, custom);
  useEffect(() => {
    setLoading(true);
    const owners = who ? [who] : branch ? staff.filter((s) => s.branch === branch).map((s) => s.id) : [];
    let q: any = kind === "calls"
      ? supabase.from("calls").select("*").gte("created_time", r.from + "T00:00:00+05:30").lte("created_time", r.to + "T23:59:59+05:30").order("created_time", { ascending: false })
      : status === "Overdue"
        ? supabase.from("tasks").select("*").neq("status", "Completed").lt("due_date", today()).order("due_date")
        : supabase.from("tasks").select("*").or(`and(created_time.gte.${r.from}T00:00:00+05:30,created_time.lte.${r.to}T23:59:59+05:30),and(closed_time.gte.${r.from}T00:00:00+05:30,closed_time.lte.${r.to}T23:59:59+05:30),and(due_date.gte.${r.from},due_date.lte.${r.to})`).order("due_date", { ascending: false });
    if (owners.length) q = q.in("owner_id", owners);
    if (status && !(kind === "tasks" && status === "Overdue")) q = q.eq(kind === "calls" ? "call_status" : "status", status);
    q = q.order("id");   // stable order for paging
    fetchAll<any>((a, b) => q.range(a, b)).then(async (data: any[]) => {
      setRows(data);
      const ids = [...new Set((data ?? []).map((x: any) => x.what_id).filter(Boolean))] as string[];
      const out: Record<string, any> = {};
      for (let i = 0; i < ids.length; i += 150) { const { data: ls } = await supabase.from("leads").select("id,full_name,phone,mobile,email").in("id", ids.slice(i, i + 150)); (ls ?? []).forEach((l: any) => (out[l.id] = l)); }
      setLeads(out); setLoading(false);
    });
  }, [kind, r.from, r.to, who, branch, status, staff, tick]);
  const lead = (x: any) => leads[x.what_id];
  const statuses = kind === "calls" ? ["Completed", "Scheduled", "Overdue", "Cancelled"] : ["Not Started", "In Progress", "Completed", "Waiting for input", "Deferred", "Overdue"];
  const sum = kind === "calls" ? { total: rows.length, made: rows.filter((x) => x.duration_sec > 0).length, talk: rows.reduce((a, x) => a + (x.duration_sec ?? 0), 0) / 60,
    sched: rows.filter((x) => x.call_status === "Scheduled").length, over: rows.filter((x) => x.call_status === "Overdue").length } : null;
  const exportCsv = () => downloadCsv(`${kind}-${r.from}-${r.to}`, rows.map((x) => kind === "calls"
    ? { When: when(x.created_time), "Team member": names[x.owner_id], Lead: lead(x)?.full_name, Phone: lead(x)?.mobile || lead(x)?.phone, Email: lead(x)?.email, Type: x.call_type, Status: x.call_status, Minutes: Math.round((x.duration_sec ?? 0) / 6) / 10, Subject: x.subject }
    : { Task: x.subject, "Team member": names[x.owner_id], Lead: lead(x)?.full_name, Phone: lead(x)?.mobile || lead(x)?.phone, Due: x.due_date, Status: x.status, Priority: x.priority, Closed: when(x.closed_time) }));
  return (<>
    <div className="top"><div><h1>Activity</h1><div className="sub">Every call and task, with the lead’s name and phone</div></div><LiveBadge /></div>
    <div className="filters">
      <div className="seg">{(["calls", "tasks"] as Kind[]).map((k) => <button key={k} className={kind === k ? "on" : ""} onClick={() => { setKind(k); setStatus(""); }}>{k === "calls" ? "📞 Calls" : "✅ Tasks"}</button>)}</div>
      <div className="seg">{PERIODS.map((p) => <button key={p.key} className={period === p.key ? "on" : ""} onClick={() => setPeriod(p.key)}>{p.label}</button>)}</div>
      {period === "custom" && <><input type="date" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} /><input type="date" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} /></>}
    </div>
    <div className="filters">
      <select value={branch} onChange={(e) => { setBranch(e.target.value); setWho(""); }}><option value="">All branches</option>{Object.entries(BRANCH_NAME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <select value={who} onChange={(e) => setWho(e.target.value)}><option value="">All team members</option>{staff.filter((s) => !branch || s.branch === branch).map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select>
      <select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Any status</option>{statuses.map((s) => <option key={s}>{s}</option>)}</select>
      <button className="btn ghost" onClick={exportCsv}>⬇ Export CSV</button>
    </div>
    {sum && <div className="grid k6" style={{ marginBottom: 14 }}>
      {[["Calls logged", sum.total], ["Connected", sum.made], ["Talk time", mins(sum.talk)], ["Scheduled", sum.sched], ["Overdue", sum.over]].map(([l, v]) =>
        <div key={l as string} className="card kpi"><div className="l">{l}</div><div className={"v " + (l === "Overdue" && sum.over ? "bad" : "")}>{v}</div></div>)}</div>}
    <div className="card tbl" style={{ maxHeight: 680, opacity: loading ? 0.5 : 1 }}><table>
      <thead><tr>{(kind === "calls" ? ["When", "Team member", "Lead", "Phone", "Type", "Status", "Length"] : ["Task", "Team member", "Lead", "Phone", "Due", "Status", "Closed"]).map((h) => <th key={h} className="l">{h}</th>)}</tr></thead>
      <tbody>{rows.slice(0, 1500).map((x) => <tr key={x.id}>
        {kind === "calls" ? <td className="l">{when(x.created_time)}</td> : <td className="l" style={{ whiteSpace: "normal" }}><a target="_blank" href={ZOHO + "Tasks/" + x.id}>{x.subject}</a></td>}
        <td className="l"><Link href={`/user?id=${x.owner_id}`}>{names[x.owner_id] ?? "—"}</Link></td>
        <td className="l">{lead(x) ? <a target="_blank" href={ZOHO + "Leads/" + x.what_id}>{lead(x).full_name}</a> : <span className="muted">–</span>}</td>
        <td className="l">{lead(x)?.mobile || lead(x)?.phone || <span className="muted">–</span>}</td>
        {kind === "calls" ? <>
          <td className="l">{x.call_type ?? "–"}</td>
          <td className="l"><span className={"pill " + (x.call_status === "Overdue" ? "red" : x.call_status === "Completed" ? "green" : "grey")}>{x.call_status ?? "–"}</span></td>
          <td className="l">{mins((x.duration_sec ?? 0) / 60)}</td></> : <>
          <td className="l"><span className={x.due_date && x.due_date < today() && x.status !== "Completed" ? "bad" : ""}>{x.due_date ?? "–"}</span></td>
          <td className="l"><span className={"pill " + (x.status === "Completed" ? "green" : "grey")}>{x.status}</span></td>
          <td className="l">{when(x.closed_time)}</td></>}
      </tr>)}</tbody></table>{!rows.length && !loading && <div className="empty">Nothing here.</div>}
      {rows.length > 1500 && <div className="sub" style={{ padding: 10 }}>Showing first 1,500 of {rows.length.toLocaleString()} — totals above include all. Use Export CSV for the full list.</div>}</div>
  </>);
}
