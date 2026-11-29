"use client";
import { useEffect, useMemo, useState } from "react";
import { LiveBadge } from "@/components/Shell";
import LeadTable, { LeadFilter } from "@/components/LeadTable";
import { Donut, CONTACT_COLORS } from "@/components/Charts";
import { BRANCH_NAME, Mix, PERIODS, PeriodKey, Staff, loadMix, loadStaff, periodRange, today } from "@/lib/data";

export default function Leads() {
  const [staff, setStaff] = useState<Staff[]>([]);
  const [period, setPeriod] = useState<PeriodKey | "all">("month");
  const [custom, setCustom] = useState({ from: today(), to: today() });
  const [f, setF] = useState<LeadFilter & { branch?: string; who?: string; role?: "owner" | "creator" | "either" }>({ contact: "", role: "owner" });
  const [q, setQ] = useState(""); const [opts, setOpts] = useState<Mix[]>([]); const [mix, setMix] = useState<Mix[]>([]);
  useEffect(() => { loadStaff().then(setStaff); loadMix("2000-01-01", today()).then(setOpts).catch(() => {}); }, []);
  const range = period === "all" ? { from: "", to: "" } : periodRange(period, custom);
  useEffect(() => { loadMix(range.from || "2000-01-01", range.to || today(), f.who || undefined).then(setMix).catch(() => {}); }, [range.from, range.to, f.who]);
  useEffect(() => { const t = setTimeout(() => setF((x) => ({ ...x, q })), 350); return () => clearTimeout(t); }, [q]);
  const names = useMemo(() => Object.fromEntries(staff.map((s) => [s.id, s.full_name])), [staff]);
  const filter: LeadFilter = {
    from: range.from || undefined, to: range.to || undefined, contact: f.contact, source: f.source, status: f.status, q: f.q,
    ...(f.who ? (f.role === "creator" ? { creator: f.who } : f.role === "either" ? { either: f.who } : { owner: f.who }) : {}),
    ...(f.branch && !f.who ? { owners: staff.filter((s) => s.branch === f.branch).map((s) => s.id) } : {}),
  };
  const by = (d: string) => mix.filter((m) => m.dim === d);
  const list = (d: string) => [...new Set(opts.filter((m) => m.dim === d).map((m) => m.label))].filter((x) => x !== "(none)").sort();

  return (<>
    <div className="top"><div><h1>Leads</h1><div className="sub">Every lead with name, phone and email · search, filter, export</div></div><LiveBadge /></div>
    <div className="filters">
      <input placeholder="🔎 Search name, phone or email" value={q} onChange={(e) => setQ(e.target.value)} style={{ minWidth: 260 }} />
      <div className="seg">{[...PERIODS, { key: "all", label: "All time" }].map((p) =>
        <button key={p.key} className={period === p.key ? "on" : ""} onClick={() => setPeriod(p.key as any)}>{p.label}</button>)}</div>
      {period === "custom" && <><input type="date" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
        <input type="date" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} /></>}
    </div>
    <div className="filters">
      <select value={f.branch ?? ""} onChange={(e) => setF({ ...f, branch: e.target.value })}><option value="">All branches</option>
        {Object.entries(BRANCH_NAME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <select value={f.who ?? ""} onChange={(e) => setF({ ...f, who: e.target.value })}><option value="">All team members</option>
        {staff.filter((s) => !f.branch || s.branch === f.branch).map((s) => <option key={s.id} value={s.id}>{s.full_name} · {s.team}</option>)}</select>
      {f.who && <div className="seg">{([["owner", "Assigned to"], ["creator", "Created by"], ["either", "Either"]] as const).map(([k, l]) =>
        <button key={k} className={f.role === k ? "on" : ""} onClick={() => setF({ ...f, role: k })}>{l}</button>)}</div>}
      <select value={f.contact} onChange={(e) => setF({ ...f, contact: e.target.value as any })}>
        <option value="">Any contact status</option><option value="never">Never contacted</option><option value="late">Contacted after 24h</option><option value="ontime">Contacted within 24h</option></select>
      <select value={f.source ?? ""} onChange={(e) => setF({ ...f, source: e.target.value || undefined })}><option value="">All sources</option>{list("source").map((s) => <option key={s}>{s}</option>)}</select>
      <select value={f.status ?? ""} onChange={(e) => setF({ ...f, status: e.target.value || undefined })}><option value="">All statuses</option>{list("status").map((s) => <option key={s}>{s}</option>)}</select>
    </div>
    <div className="grid c3" style={{ marginBottom: 14 }}>
      <div className="card"><h2>Contact speed</h2><Donut data={by("contact")} colors={CONTACT_COLORS} /></div>
      <div className="card"><h2>Lead source</h2><Donut data={by("source")} /></div>
      <div className="card"><h2>Lead status</h2><Donut data={by("status")} /></div>
    </div>
    <div className="card"><LeadTable f={filter} names={names} exportName={`leads-${range.from || "all"}-${range.to || today()}`} /></div>
  </>);
}
