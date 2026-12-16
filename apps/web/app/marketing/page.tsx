"use client";
import { useEffect, useMemo, useState } from "react";
import { LiveBadge, useLive } from "@/components/Shell";
import { supabase } from "@/lib/supabase";

// Marketing tab (17 Dec 2026). Shows the same report the marketing team gets by email at 9:31 AM IST
// (surrey-email-assets → worker/src/marketing.py). The email worker saves each day's report in Supabase
// `marketing_daily` (day, data jsonb). Report day = yesterday (India day).
type Per = { id: string; name: string; role: string; branch: string; created_y: number; assigned_y: number; cold_y: number;
  owned_m: number; created_m: number; ret_y: number; ret_m: number; roi: number; rank: number };
type Cold = { id: string; lead: string; phone: string; office: string; by: string; at: string; note: string };
type Unt = { id: string; lead: string; phone: string; owner: string; source: string; office: string; created: string };
type Rep = { day: string; date_label: string; month_label: string; per: Per[]; cold: Cold[]; untouched: Unt[];
  tot: Record<string, { created: number; assigned: number; cold: number; ret: number }>;
  cold_all: number; cold_team: number; ret_all: number; created_all: number; assigned_all: number };

const BR: [string, string][] = [["ludhiana", "Ludhiana"], ["karnal", "Karnal"], ["surrey_canada", "Surrey (Canada)"]];
const CRM = "https://crm.zoho.in/crm/org60059564997/tab/Leads/";
const tm = (s: string) => (s ? new Date(s).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "");
const roiCls = (v: number) => (v >= 10 ? "green" : v >= 5 ? "amber" : "red");

export default function Marketing() {
  const { tick } = useLive();
  const [days, setDays] = useState<string[]>([]);
  const [day, setDay] = useState("");
  const [rep, setRep] = useState<Rep | null>(null);
  const [err, setErr] = useState("");
  const [sort, setSort] = useState<keyof Per>("rank");
  const [q, setQ] = useState("");

  useEffect(() => {
    supabase.from("marketing_daily").select("day").order("day", { ascending: false }).limit(60).then(({ data, error }) => {
      if (error) return setErr(error.message);
      const ds = (data ?? []).map((r: { day: string }) => r.day);
      setDays(ds);
      setDay((d) => d || ds[0] || "");
    });
  }, [tick]);
  useEffect(() => {
    if (!day) return;
    supabase.from("marketing_daily").select("data").eq("day", day).single().then(({ data, error }) => {
      if (error) return setErr(error.message);
      setErr(""); setRep((data as { data: Rep }).data);
    });
  }, [day, tick]);

  const cold = useMemo(() => (rep?.cold ?? []).filter((c) => !q || `${c.by} ${c.lead} ${c.note}`.toLowerCase().includes(q.toLowerCase())), [rep, q]);
  const coldBy = useMemo(() => {
    const m: Record<string, number> = {};
    (rep?.cold ?? []).forEach((c) => (m[c.by || "–"] = (m[c.by || "–"] ?? 0) + 1));
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  }, [rep]);

  return (<>
    <div className="top"><div><h1>Marketing</h1>
      <div className="sub">Daily sales team lead report – the same data the marketing team gets by email at 9:31 AM (report day = yesterday).</div></div>
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <select value={day} onChange={(e) => setDay(e.target.value)}>{days.map((d) => <option key={d} value={d}>{new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</option>)}</select>
        <LiveBadge /></div></div>
    {err && <div className="card bad" style={{ marginBottom: 14 }}>{err}</div>}
    {!rep && !err && <div className="card empty">{days.length ? "Loading…" : "No report yet – the first one is saved at 9:31 AM IST."}</div>}
    {rep && <>
      <div className="grid k6" style={{ marginBottom: 16 }}>
        {[["Leads created", rep.created_all, ""], ["Leads assigned", rep.assigned_all, ""], ["Marked cold", rep.cold_all, rep.cold_all ? "bad" : "good"],
          ["Retained (paid)", rep.ret_all, rep.ret_all ? "good" : ""], ["New leads untouched", rep.untouched.length, rep.untouched.length ? "bad" : "good"],
          ["Team members", rep.per.length, ""]].map(([l, v, c]) =>
          <div key={l as string} className="card kpi"><div className="l">{l}</div><div className={"v " + c}>{v}</div><div className="h">{rep.date_label}</div></div>)}
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h2>Yesterday by office</h2>
        <div className="tbl"><table><thead><tr><th className="l">Office</th><th>Created</th><th>Assigned</th><th>Cold</th><th>Retained</th></tr></thead>
          <tbody>{BR.map(([k, n]) => { const t = rep.tot[k] ?? { created: 0, assigned: 0, cold: 0, ret: 0 };
            return <tr key={k}><td className="l"><b>{n}</b></td><td>{t.created}</td><td>{t.assigned}</td><td className={t.cold ? "bad" : ""}>{t.cold}</td><td className={t.ret ? "good" : ""}>{t.ret}</td></tr>; })}
            <tr><td className="l"><b>All offices</b></td><td><b>{rep.created_all}</b></td><td><b>{rep.assigned_all}</b></td><td><b>{rep.cold_all}</b></td><td><b>{rep.ret_all}</b></td></tr></tbody></table></div>
        {rep.cold_all > rep.cold_team && <div className="sub" style={{ marginTop: 8 }}>{rep.cold_all - rep.cold_team} cold lead(s) were set by staff outside the sales roles (included in the cold list).</div>}
      </div>

      <div className={"card" + (rep.untouched.length ? " bad" : "")} style={{ marginBottom: 16 }}>
        <h2>New leads from yesterday with no call and no note ({rep.untouched.length})</h2>
        <div className="sub" style={{ marginBottom: 8 }}>Still on Reema, Rakesh, Boota or Mannveer.</div>
        {rep.untouched.length ? <div className="tbl"><table><thead><tr><th className="l">Lead</th><th className="l">Phone</th><th className="l">Owner</th><th className="l">Source</th><th className="l">Office</th><th>Created</th></tr></thead>
          <tbody>{rep.untouched.map((u) => <tr key={u.id}><td className="l"><a href={CRM + u.id} target="_blank" rel="noreferrer"><b>{u.lead}</b></a></td>
            <td className="l">{u.phone ? <a href={"tel:" + u.phone.replace(/[^\d+]/g, "")}>{u.phone}</a> : "–"}</td><td className="l">{u.owner}</td><td className="l">{u.source}</td><td className="l">{u.office}</td><td>{tm(u.created)}</td></tr>)}</tbody></table></div>
          : <div className="good">✓ Every new lead already has a call or a note.</div>}
      </div>

      {BR.map(([k, n]) => { const P = rep.per.filter((p) => p.branch === k).sort((a, b) => sort === "rank" || sort === "name" || sort === "role" || sort === "branch" || sort === "id"
          ? (sort === "rank" ? a.rank - b.rank : String(a[sort]).localeCompare(String(b[sort]))) : (b[sort] as number) - (a[sort] as number));
        if (!P.length) return null;
        const H = ({ k: key, t }: { k: keyof Per; t: string }) => <th style={{ cursor: "pointer", whiteSpace: "nowrap" }} onClick={() => setSort(key)}>{t}{sort === key ? " ▾" : ""}</th>;
        return <div key={k} className="card" style={{ marginBottom: 16 }}>
          <h2>{n} branch <span className="sub">· {P.length} team members · {rep.month_label}</span></h2>
          <div className="tbl"><table><thead><tr><H k="rank" t="Rank" /><th className="l">Name</th><th className="l">Role</th><H k="created_y" t="Created yday" />
            <H k="cold_y" t="Cold yday" /><H k="owned_m" t="Leads owned (month)" /><H k="created_m" t="Created (month)" /><H k="ret_m" t="Retained (month)" /><H k="roi" t="ROI" /></tr></thead>
            <tbody>{P.map((p) => <tr key={p.id}><td><b>{p.rank === 1 ? "🏆 1" : p.rank}</b></td><td className="l"><b>{p.name}</b></td><td className="l sub">{p.role}</td>
              <td>{p.created_y}</td><td className={p.cold_y ? "bad" : ""}>{p.cold_y}</td><td>{p.owned_m}</td><td>{p.created_m}</td>
              <td className={p.ret_m ? "good" : ""}><b>{p.ret_m}</b></td><td><span className={"pill " + roiCls(p.roi)}>{p.roi}%</span></td></tr>)}</tbody></table></div>
        </div>; })}
      <div className="sub" style={{ marginBottom: 16 }}>ROI = retained (paid) this month ÷ leads the person created this month (cold included) × 100. Rank: ROI, then retained, then leads created. Click a column to sort.</div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h2>Leads marked cold yesterday ({rep.cold.length})</h2>
        <div style={{ margin: "6px 0 10px", display: "flex", flexWrap: "wrap", gap: 6 }}>{coldBy.map(([n, c]) => <span key={n} className="pill red">{n}: {c}</span>)}</div>
        <input placeholder="Search member, lead or note…" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 320, marginBottom: 10 }} />
        <div className="tbl"><table><thead><tr><th className="l">Made cold by</th><th>Time</th><th className="l">Office</th><th className="l">Lead</th><th className="l">Phone</th><th className="l">Last note</th></tr></thead>
          <tbody>{cold.map((c) => <tr key={c.id}><td className="l"><b>{c.by || "–"}</b></td><td>{tm(c.at)}</td><td className="l">{c.office}</td>
            <td className="l"><a href={CRM + c.id} target="_blank" rel="noreferrer"><b>{c.lead}</b></a></td>
            <td className="l">{c.phone ? <a href={"tel:" + c.phone.replace(/[^\d+]/g, "")}>{c.phone}</a> : "–"}</td>
            <td className="l" style={{ minWidth: 220 }}>{c.note || <span className="bad">No note</span>}</td></tr>)}</tbody></table></div>
        <div className="sub" style={{ marginTop: 8 }}>Cold leads move to Reema Rawalia by workflow – her job is to make them hot again and give them back to the team.</div>
      </div>
    </>}
  </>);
}
