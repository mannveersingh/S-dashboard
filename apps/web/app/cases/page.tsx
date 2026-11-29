"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { LiveBadge, useLive } from "@/components/Shell";
import { Donut } from "@/components/Charts";
import Num from "@/components/Num";
import { supabase } from "@/lib/supabase";
import { CASE_PERIODS, CaseRow, OUTCOME_COLORS, STAGE_ORDER, Staff, ZOHO, caseRange, downloadCsv, loadCases, loadStaff, when } from "@/lib/data";

const OUT = ["Approved", "Refused", "On hold", "In progress", "Closed"];
export default function Cases() {
  const { tick } = useLive();
  const [p, setP] = useState("all"); const [rows, setRows] = useState<CaseRow[]>([]); const [staff, setStaff] = useState<Staff[]>([]);
  const [list, setList] = useState<any[]>([]); const [listKind, setListKind] = useState<"Hold" | "Refusal" | "Appoved">("Hold"); const [sort, setSort] = useState("rate");
  const r = caseRange(p);
  useEffect(() => { loadStaff().then(setStaff); }, []);
  useEffect(() => { loadCases(r.from, r.to).then(setRows).catch(() => {}); }, [p, tick]);
  useEffect(() => {
    let q = supabase.from("deals").select("id,deal_name,stage,counselor_owner_id,owner_id,visa_type,visa_country,reason_for_loss,retained_date,modified_time,office_location").eq("stage", listKind).order("modified_time", { ascending: false }).limit(300);
    if (r.from) q = q.gte("retained_date", r.from);
    q.then(({ data }) => setList(data ?? []));
  }, [listKind, p, tick]);
  const names = useMemo(() => Object.fromEntries(staff.map((s) => [s.id, s.full_name])), [staff]);
  const by = (d: string) => rows.filter((x) => x.dim === d);
  const out = Object.fromEntries(by("outcome").map((x) => [x.k1, x.deals]));
  const total = by("outcome").reduce((a, b) => a + b.deals, 0);
  const decided = (out.Approved ?? 0) + (out.Refused ?? 0);
  const rate = decided ? Math.round(((out.Refused ?? 0) / decided) * 1000) / 10 : 0;
  const stages = by("stage").sort((a, b) => STAGE_ORDER.indexOf(a.k1) - STAGE_ORDER.indexOf(b.k1));
  const maxStage = Math.max(1, ...stages.map((s) => s.deals));
  const months = useMemo(() => { const m: Record<string, any> = {}; by("month_outcome").forEach((x) => { (m[x.k1] ??= { month: x.k1 })[x.k2 ?? ""] = x.deals; });
    return Object.values(m).sort((a: any, b: any) => a.month.localeCompare(b.month)).slice(-18); }, [rows]);
  const counselors = useMemo(() => { const m: Record<string, any> = {}; by("counselor").forEach((x) => { const o = (m[x.k1] ??= { id: x.k1, total: 0 }); o[x.k2 ?? ""] = x.deals; o.total += x.deals; });
    return Object.values(m).map((o: any) => ({ ...o, rate: (o.Approved ?? 0) + (o.Refused ?? 0) ? Math.round(((o.Refused ?? 0) / ((o.Approved ?? 0) + (o.Refused ?? 0))) * 1000) / 10 : null }))
      .filter((o: any) => o.id !== "(none)").sort((a: any, b: any) => sort === "rate" ? (b.rate ?? -1) - (a.rate ?? -1) : (b[sort] ?? 0) - (a[sort] ?? 0)); }, [rows, sort]);
  const visas = useMemo(() => { const m: Record<string, any> = {}; by("visa").forEach((x) => { (m[x.k1] ??= { visa: x.k1 })[x.k2 ?? ""] = x.deals; });
    return Object.values(m).sort((a: any, b: any) => OUT.reduce((s, k) => s + (b[k] ?? 0), 0) - OUT.reduce((s, k) => s + (a[k] ?? 0), 0)).slice(0, 10); }, [rows]);

  return (<>
    <div className="top"><div><h1>Cases & refusals</h1><div className="sub">Approved · refused · on hold · in progress — from Zoho Deals (period = retained date)</div></div><LiveBadge /></div>
    <div className="filters"><div className="seg">{CASE_PERIODS.map(([k, l]) => <button key={k} className={p === k ? "on" : ""} onClick={() => setP(k)}>{l}</button>)}</div></div>
    <div className="grid k6" style={{ marginBottom: 14 }}>
      {[["Total cases", total, ""], ["Approved", out.Approved ?? 0, "good"], ["Refused", out.Refused ?? 0, "bad"], ["Refusal rate", rate, rate > 60 ? "bad" : ""], ["On hold", out["On hold"] ?? 0, ""], ["In progress", out["In progress"] ?? 0, ""]].map(([l, v, c]) =>
        <div key={l as string} className="card kpi"><div className="l">{l}</div><div className={"v " + c}><Num v={v as number} fmt={l === "Refusal rate" ? (n) => n.toFixed(1) + "%" : undefined} /></div>
          {l === "Refusal rate" && <div className="h">refused ÷ (approved + refused)</div>}</div>)}
    </div>
    <div className="grid c2" style={{ marginBottom: 14 }}>
      <div className="card"><h2>Case pipeline by stage</h2>
        {stages.map((s, i) => <div key={s.k1} className="funnel-row"><span>{s.k1 === "Appoved" ? "Approved" : s.k1}</span>
          <div className="bar" style={{ height: 12 }}><motion.i initial={{ width: 0 }} animate={{ width: `${(s.deals / maxStage) * 100}%` }} transition={{ duration: 1, delay: i * 0.04, ease: [0.16, 1, 0.3, 1] }}
            style={{ animation: "none", background: s.k1 === "Refusal" ? "linear-gradient(90deg,#ff2e4d,#ff6b81)" : s.k1 === "Appoved" ? "linear-gradient(90deg,#34d399,#22d3ee)" : s.k1 === "Hold" ? "linear-gradient(90deg,#fbbf24,#fb923c)" : undefined }} /></div>
          <b style={{ textAlign: "right" }}>{s.deals}</b></div>)}</div>
      <div className="card"><h2>Outcomes</h2><Donut data={by("outcome").map((x) => ({ label: x.k1, n: x.deals }))} colors={OUTCOME_COLORS} height={190} />
        <h2 style={{ marginTop: 18 }}>Why cases are on hold</h2><Donut data={by("hold_reason").map((x) => ({ label: x.k1.length > 60 ? x.k1.slice(0, 58) + "…" : x.k1, n: x.deals }))} height={170} /></div>
    </div>
    <div className="card" style={{ marginBottom: 14 }}><h2>Outcomes by month</h2>
      <ResponsiveContainer width="100%" height={280}><BarChart data={months}><CartesianGrid vertical={false} /><XAxis dataKey="month" fontSize={11} /><YAxis fontSize={11} width={34} /><Tooltip /><Legend />
        {OUT.map((o) => <Bar key={o} dataKey={o} stackId="a" fill={OUTCOME_COLORS[o]} radius={o === "Closed" ? [4, 4, 0, 0] : 0} animationDuration={1200} />)}</BarChart></ResponsiveContainer></div>
    <div className="grid c2" style={{ marginBottom: 14 }}>
      <div className="card"><div className="top" style={{ marginBottom: 8 }}><h2 style={{ margin: 0 }}>Refusal rate by counselor</h2>
        <button className="btn ghost" onClick={() => downloadCsv("refusal-by-counselor", counselors.map((c: any) => ({ Counselor: names[c.id] ?? c.id, Cases: c.total, Approved: c.Approved ?? 0, Refused: c.Refused ?? 0, "On hold": c["On hold"] ?? 0, "In progress": c["In progress"] ?? 0, "Refusal %": c.rate ?? "" })))}>⬇ CSV</button></div>
        <div className="tbl" style={{ maxHeight: 460 }}><table><thead><tr><th className="l">Counselor</th>{[["total", "Cases"], ["Approved", "Approved"], ["Refused", "Refused"], ["On hold", "Hold"], ["In progress", "Active"], ["rate", "Refusal %"]].map(([k, l]) =>
          <th key={k} onClick={() => setSort(k)}>{l}{sort === k ? " ↓" : ""}</th>)}</tr></thead>
          <tbody>{counselors.map((c: any) => <tr key={c.id}><td className="l"><Link href={`/user?id=${c.id}`}>{names[c.id] ?? "—"}</Link></td><td>{c.total}</td>
            <td className="good">{c.Approved ?? 0}</td><td className="bad">{c.Refused ?? 0}</td><td>{c["On hold"] ?? 0}</td><td>{c["In progress"] ?? 0}</td>
            <td>{c.rate === null ? <span className="muted">–</span> : <span className={"pill " + (c.rate >= 70 ? "red" : c.rate >= 40 ? "amber" : "green")}>{c.rate}%</span>}</td></tr>)}</tbody></table></div></div>
      <div className="card"><h2>By visa type</h2>
        <ResponsiveContainer width="100%" height={460}><BarChart data={visas} layout="vertical" margin={{ left: 30 }}><CartesianGrid horizontal={false} /><XAxis type="number" fontSize={11} /><YAxis type="category" dataKey="visa" fontSize={11} width={110} /><Tooltip /><Legend />
          {OUT.map((o) => <Bar key={o} dataKey={o} stackId="v" fill={OUTCOME_COLORS[o]} animationDuration={1200} />)}</BarChart></ResponsiveContainer></div>
    </div>
    <div className="card">
      <div className="tabs">{([["Hold", "⏸ On hold"], ["Refusal", "✖ Refused"], ["Appoved", "✔ Approved"]] as const).map(([k, l]) => <button key={k} className={listKind === k ? "on" : ""} onClick={() => setListKind(k)}>{l}</button>)}</div>
      <div className="top" style={{ marginBottom: 8 }}><span className="sub">{list.length} cases (latest first)</span>
        <button className="btn ghost" onClick={() => downloadCsv(`cases-${listKind}`, list.map((x) => ({ Case: x.deal_name, Counselor: names[x.counselor_owner_id] ?? "", "File owner": names[x.owner_id] ?? "", Visa: x.visa_type, Country: x.visa_country, Office: x.office_location, Reason: x.reason_for_loss, Retained: x.retained_date, "Last change": when(x.modified_time), Link: ZOHO + "Potentials/" + x.id })))}>⬇ CSV</button></div>
      <div className="tbl" style={{ maxHeight: 520 }}><table><thead><tr>{["Case", "Counselor", "File owner", "Visa", "Country", "Office", listKind === "Hold" ? "Hold reason" : "Retained", "Last change"].map((h) => <th key={h} className="l">{h}</th>)}</tr></thead>
        <tbody>{list.map((x) => <tr key={x.id}><td className="l"><a target="_blank" href={ZOHO + "Potentials/" + x.id}><b>{x.deal_name}</b></a></td>
          <td className="l">{names[x.counselor_owner_id] ?? "—"}</td><td className="l">{names[x.owner_id] ?? "—"}</td><td className="l">{x.visa_type ?? "–"}</td><td className="l">{x.visa_country ?? "–"}</td>
          <td className="l">{x.office_location ?? "–"}</td><td className="l" style={{ whiteSpace: "normal", maxWidth: 320 }}>{listKind === "Hold" ? (x.reason_for_loss ?? <span className="muted">no reason given</span>) : (x.retained_date ?? "–")}</td>
          <td className="l">{when(x.modified_time)}</td></tr>)}</tbody></table></div>
    </div>
  </>);
}
