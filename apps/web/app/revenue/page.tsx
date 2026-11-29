"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { LiveBadge, useLive } from "@/components/Shell";
import Num from "@/components/Num";
import { supabase } from "@/lib/supabase";
import { CASE_PERIODS, CUR_SYMBOL, CaseRow, Staff, ZOHO, caseRange, downloadCsv, fetchAll, loadCases, loadStaff, money } from "@/lib/data";

export default function Revenue() {
  const { tick } = useLive();
  const [p, setP] = useState("year"); const [rows, setRows] = useState<CaseRow[]>([]); const [staff, setStaff] = useState<Staff[]>([]);
  const [cur, setCur] = useState("Indian Rupee"); const [pending, setPending] = useState<any[]>([]);
  const r = caseRange(p);
  useEffect(() => { loadStaff().then(setStaff); }, []);
  useEffect(() => { loadCases(r.from, r.to).then(setRows).catch(() => {}); }, [p, tick]);
  useEffect(() => {
    let q = supabase.from("deal_money").select("id,deal_name,counselor_owner_id,stage,booked,collected,retained_date,second_payment_conf,office_location").eq("cur", cur).gt("booked", 0).order("retained_date", { ascending: false }).order("id");
    if (r.from) q = q.gte("retained_date", r.from);
    fetchAll<any>((a, b) => q.range(a, b)).then((data) => setPending(data.map((d: any) => ({ ...d, due: Number(d.booked) - Number(d.collected) })).filter((d: any) => d.due > 0 && !["Refusal", "Closed by Ourside"].includes(d.stage)).sort((a: any, b: any) => b.due - a.due).slice(0, 200)));
  }, [cur, p, tick]);
  const names = useMemo(() => Object.fromEntries(staff.map((s) => [s.id, s.full_name])), [staff]);
  const by = (d: string) => rows.filter((x) => x.dim === d);
  const currencies = by("currency").filter((x) => x.k1 !== "Unknown").sort((a, b) => b.deals - a.deals);
  const c = currencies.find((x) => x.k1 === cur) ?? { deals: 0, booked: 0, collected: 0 } as any;
  const pend = Math.max(0, (c.booked ?? 0) - (c.collected ?? 0)); const pct = c.booked ? Math.round(((c.collected ?? 0) / c.booked) * 100) : 0;
  const months = by("month").filter((x) => x.k2 === cur).sort((a, b) => a.k1.localeCompare(b.k1)).slice(-18).map((x) => ({ month: x.k1, Booked: x.booked, Collected: x.collected }));
  const couns = by("counselor_money").filter((x) => x.k2 === cur && x.k1 !== "(none)").sort((a, b) => (b.collected ?? 0) - (a.collected ?? 0));
  const offices = by("office").filter((x) => x.k2 === cur);
  const fmt = (n: number) => money(n, cur);
  const maxC = Math.max(1, ...couns.map((x) => x.collected ?? 0));

  return (<>
    <div className="top"><div><h1>Revenue</h1><div className="sub">Fees booked vs money collected (confirmed payments) · each currency separate · period = retained date</div></div><LiveBadge /></div>
    <div className="filters">
      <div className="seg">{CASE_PERIODS.map(([k, l]) => <button key={k} className={p === k ? "on" : ""} onClick={() => setP(k)}>{l}</button>)}</div>
      <div className="seg">{currencies.map((x) => <button key={x.k1} className={cur === x.k1 ? "on" : ""} onClick={() => setCur(x.k1)}>{CUR_SYMBOL[x.k1]} {x.k1.split(" ")[0]}</button>)}</div>
    </div>
    <div className="grid k6" style={{ marginBottom: 14 }}>
      <div className="card kpi"><div className="l">Fees booked</div><div className="v"><Num v={c.booked ?? 0} fmt={fmt} /></div><div className="h">{c.deals} deals</div></div>
      <div className="card kpi"><div className="l">Collected</div><div className="v good"><Num v={c.collected ?? 0} fmt={fmt} /></div><div className="h">confirmed payments</div></div>
      <div className="card kpi"><div className="l">Pending</div><div className="v bad"><Num v={pend} fmt={fmt} /></div><div className="h">booked − collected</div></div>
      <div className="card kpi"><div className="l">Collection rate</div><div className="v"><Num v={pct} fmt={(n) => Math.round(n) + "%"} /></div><div className="bar" style={{ marginTop: 10 }}><i style={{ width: pct + "%" }} /></div></div>
      <div className="card kpi"><div className="l">Avg fee / deal</div><div className="v"><Num v={c.deals ? (c.booked ?? 0) / c.deals : 0} fmt={fmt} /></div></div>
      <div className="card kpi"><div className="l">Profit</div><div className="v muted" style={{ fontSize: 18 }}>needs expenses</div><div className="h">Zoho has no cost data — add expenses to calculate profit</div></div>
    </div>
    <div className="grid c2" style={{ marginBottom: 14 }}>
      <div className="card"><h2>Booked vs collected by month</h2>
        <ResponsiveContainer width="100%" height={280}><AreaChart data={months}>
          <defs><linearGradient id="rb" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#7c3aed" stopOpacity={0.45} /><stop offset="100%" stopColor="#7c3aed" stopOpacity={0} /></linearGradient>
            <linearGradient id="rc" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#059669" stopOpacity={0.45} /><stop offset="100%" stopColor="#059669" stopOpacity={0} /></linearGradient></defs>
          <CartesianGrid vertical={false} /><XAxis dataKey="month" fontSize={11} /><YAxis fontSize={11} width={70} tickFormatter={(v) => fmt(v)} /><Tooltip formatter={(v: any) => fmt(Number(v))} /><Legend />
          <Area dataKey="Booked" stroke="#7c3aed" fill="url(#rb)" strokeWidth={2} animationDuration={1400} /><Area dataKey="Collected" stroke="#059669" fill="url(#rc)" strokeWidth={2} animationDuration={1400} />
        </AreaChart></ResponsiveContainer></div>
      <div className="card"><h2>All currencies</h2>
        {currencies.map((x) => <div key={x.k1} style={{ padding: "10px 0", borderBottom: "1px solid var(--line)" }}>
          <div style={{ display: "flex", justifyContent: "space-between" }}><b>{x.k1}</b><span className="sub">{x.deals} deals</span></div>
          <div style={{ display: "flex", justifyContent: "space-between", margin: "6px 0" }}><span className="good">{money(x.collected ?? 0, x.k1)} collected</span><span className="muted">of {money(x.booked ?? 0, x.k1)}</span></div>
          <div className="bar"><i style={{ width: `${x.booked ? Math.min(100, ((x.collected ?? 0) / x.booked) * 100) : 0}%` }} /></div></div>)}
        <h2 style={{ marginTop: 16 }}>By office ({cur})</h2>
        {offices.map((o) => <div key={o.k1} style={{ display: "flex", justifyContent: "space-between", padding: "5px 0" }}><span>{o.k1}</span><span><b>{fmt(o.collected ?? 0)}</b> <span className="muted">/ {fmt(o.booked ?? 0)}</span></span></div>)}
      </div>
    </div>
    <div className="grid c2">
      <div className="card"><div className="top" style={{ marginBottom: 8 }}><h2 style={{ margin: 0 }}>By counselor ({cur})</h2>
        <button className="btn ghost" onClick={() => downloadCsv(`revenue-counselors-${cur}`, couns.map((x) => ({ Counselor: names[x.k1] ?? x.k1, Deals: x.deals, Booked: x.booked, Collected: x.collected, Pending: (x.booked ?? 0) - (x.collected ?? 0) })))}>⬇ CSV</button></div>
        <div className="tbl" style={{ maxHeight: 480 }}><table><thead><tr><th className="l">Counselor</th><th>Deals</th><th>Booked</th><th>Collected</th><th className="l" style={{ width: "30%" }}>Share</th></tr></thead>
          <tbody>{couns.map((x) => <tr key={x.k1}><td className="l"><Link href={`/user?id=${x.k1}`}>{names[x.k1] ?? "—"}</Link></td><td>{x.deals}</td><td>{fmt(x.booked ?? 0)}</td><td className="good">{fmt(x.collected ?? 0)}</td>
            <td className="l"><div className="bar"><i style={{ width: `${((x.collected ?? 0) / maxC) * 100}%` }} /></div></td></tr>)}</tbody></table></div></div>
      <div className="card"><div className="top" style={{ marginBottom: 8 }}><h2 style={{ margin: 0 }}>Biggest pending balances</h2>
        <button className="btn ghost" onClick={() => downloadCsv(`pending-${cur}`, pending.map((x) => ({ Case: x.deal_name, Counselor: names[x.counselor_owner_id] ?? "", Stage: x.stage, Booked: x.booked, Collected: x.collected, Pending: x.due, Retained: x.retained_date })))}>⬇ CSV</button></div>
        <div className="tbl" style={{ maxHeight: 480 }}><table><thead><tr><th className="l">Case</th><th className="l">Counselor</th><th className="l">Stage</th><th>Pending</th></tr></thead>
          <tbody>{pending.map((x) => <tr key={x.id}><td className="l"><a target="_blank" href={ZOHO + "Potentials/" + x.id}>{x.deal_name}</a></td><td className="l">{names[x.counselor_owner_id] ?? "—"}</td>
            <td className="l"><span className="pill grey">{x.stage}</span></td><td className="bad">{fmt(x.due)}</td></tr>)}</tbody></table>
          {!pending.length && <div className="empty">No pending balances 🎉</div>}</div></div>
    </div>
  </>);
}
