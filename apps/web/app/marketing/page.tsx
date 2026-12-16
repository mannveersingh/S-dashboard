"use client";
import { useEffect, useMemo, useState } from "react";
import { LiveBadge, useLive } from "@/components/Shell";
import { supabase } from "@/lib/supabase";

// Marketing tab (17 Dec 2026). Same data the marketing team gets by email at 9:31 AM IST
// (surrey-email-assets → worker/src/marketing.py). One row per day in Supabase `marketing_daily` (day, data jsonb).
// Views: one day · this month · last month · custom range (from the 1st of last month up to the latest day).
type Per = { id: string; name: string; role: string; branch: string; created_y: number; assigned_y: number; cold_y: number;
  owned_m: number; created_m: number; ret_y: number; ret_m: number; roi: number; rank: number; calls_y?: number; noted_y?: number; warning?: number };
type Cold = { id: string; lead: string; phone: string; office: string; by: string; by_id?: string; at: string; note: string };
type Unt = { id: string; lead: string; phone: string; owner: string; source: string; office: string; created: string };
type Sug = { id: string; name: string; role: string; calls: number; noted: number; roi: number; ret_m: number; score: number };
type Rep = { day: string; date_label: string; month_label: string; per: Per[]; cold: Cold[]; untouched: Unt[];
  tot: Record<string, { created: number; assigned: number; cold: number; ret: number }>;
  cold_all: number; cold_team: number; ret_all: number; created_all: number; assigned_all: number;
  given_in?: number; moved_out?: number; suggest?: Record<string, Sug[]>; watch_names?: string[] };
type Row = { id: string; name: string; role: string; branch: string; created: number; withTeam: number; cold: number; ret: number;
  roi: number; calls: number; noted: number; owned_m?: number; created_m?: number; ret_m?: number; warning: number; rank: number };

const BR: [string, string][] = [["ludhiana", "Ludhiana"], ["karnal", "Karnal"], ["surrey_canada", "Surrey (Canada)"]];
const CRM = "https://crm.zoho.in/crm/org60059564997/tab/Leads/";
const IST = "Asia/Kolkata";
const tm = (s: string) => (s ? new Date(s).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: IST }) : "");
const dl = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const ds = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const roiCls = (v: number) => (v >= 10 ? "green" : v >= 5 ? "amber" : "red");
const iso = (d: Date) => d.toISOString().slice(0, 10);
const todayIST = () => new Date(new Date().toLocaleString("en-US", { timeZone: IST }));
const tel = (p: string) => (p ? <a href={"tel:" + p.replace(/[^\d+]/g, "")}>{p}</a> : "–");
type Mode = "day" | "month" | "last" | "custom";

function ranges() {
  const t = todayIST(); const y = t.getFullYear(), m = t.getMonth();
  const f = (yy: number, mm: number, dd: number) => iso(new Date(Date.UTC(yy, mm, dd)));
  return { thisFrom: f(y, m, 1), thisTo: f(y, m, t.getDate()), lastFrom: f(y, m - 1, 1), lastTo: f(y, m, 0) };
}

export default function Marketing() {
  const { tick } = useLive();
  const R = useMemo(ranges, []);
  const [days, setDays] = useState<string[]>([]);
  const [mode, setMode] = useState<Mode>("day");
  const [day, setDay] = useState("");
  const [from, setFrom] = useState(R.thisFrom);
  const [to, setTo] = useState(R.thisTo);
  const [reps, setReps] = useState<Rep[]>([]);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState<keyof Row>("rank");
  const [q, setQ] = useState("");

  useEffect(() => {
    supabase.from("marketing_daily").select("day").gte("day", R.lastFrom).order("day", { ascending: false }).then(({ data, error }) => {
      if (error) return setErr(error.message);
      const d = (data ?? []).map((r: { day: string }) => r.day);
      setDays(d); setDay((x) => x || d[0] || "");
    });
  }, [tick, R.lastFrom]);

  const [a, b] = mode === "day" ? [day, day] : mode === "month" ? [R.thisFrom, R.thisTo] : mode === "last" ? [R.lastFrom, R.lastTo] : [from, to];
  useEffect(() => {
    if (!a || !b) return;
    setLoading(true);
    supabase.from("marketing_daily").select("data").gte("day", a).lte("day", b).order("day").then(({ data, error }) => {
      setLoading(false);
      if (error) return setErr(error.message);
      setErr(""); setReps((data ?? []).map((r: { data: Rep }) => r.data));
    });
  }, [a, b, tick]);

  const single = mode === "day";
  const V = useMemo(() => {
    if (!reps.length) return null;
    const last = reps[reps.length - 1];
    const sum = (f: (r: Rep) => number) => reps.reduce((s, r) => s + (f(r) || 0), 0);
    const tot: Rep["tot"] = {};
    BR.forEach(([k]) => (tot[k] = { created: 0, assigned: 0, cold: 0, ret: 0 }));
    reps.forEach((r) => BR.forEach(([k]) => { const t = r.tot?.[k]; if (t) { tot[k].created += t.created; tot[k].assigned += t.assigned; tot[k].cold += t.cold; tot[k].ret += t.ret; } }));
    const m = new Map<string, Row>();
    reps.forEach((r) => r.per.forEach((p) => {
      const o = m.get(p.id) ?? { id: p.id, name: p.name, role: p.role, branch: p.branch, created: 0, withTeam: 0, cold: 0, ret: 0, roi: 0, calls: 0, noted: 0, warning: 0, rank: 0 };
      o.name = p.name; o.role = p.role; o.branch = p.branch; o.warning = p.warning ?? 0;
      o.created += p.created_y; o.withTeam += p.assigned_y; o.cold += p.cold_y; o.ret += p.ret_y; o.calls += p.calls_y ?? 0; o.noted += p.noted_y ?? 0;
      if (single) { o.owned_m = p.owned_m; o.created_m = p.created_m; o.ret_m = p.ret_m; o.roi = p.roi; }
      m.set(p.id, o);
    }));
    const rows = [...m.values()];
    if (!single) rows.forEach((o) => (o.roi = o.created ? Math.round((1000 * o.ret) / o.created) / 10 : o.ret ? 100 : 0));
    BR.forEach(([k]) => rows.filter((o) => o.branch === k)
      .sort((x, y) => single ? (last.per.find((p) => p.id === x.id)?.rank ?? 99) - (last.per.find((p) => p.id === y.id)?.rank ?? 99)
        : y.roi - x.roi || y.ret - x.ret || y.created - x.created || x.name.localeCompare(y.name))
      .forEach((o, i) => (o.rank = i + 1)));
    // suggestions – same rule as the email: 5+ calls, at least half with a proper note, no warning; 40% notes + 40% ROI + 20% calls
    let sug: Record<string, Sug[]> = {};
    if (single && last.suggest) sug = last.suggest;
    else {
      const minCalls = 5 * (single ? 1 : 1);
      const ok = rows.filter((o) => o.calls >= minCalls && !o.warning && o.noted >= 0.5 * o.calls);
      const mx = Math.max(1, ...rows.map((o) => o.calls));
      BR.forEach(([k]) => (sug[k] = ok.filter((o) => o.branch === k)
        .map((o) => ({ id: o.id, name: o.name, role: o.role, calls: o.calls, noted: o.noted, roi: o.roi, ret_m: o.ret,
          score: Math.round(10 * (40 * (o.noted / o.calls) + (40 * Math.min(o.roi, 25)) / 25 + (20 * o.calls) / mx)) / 10 }))
        .sort((x, y) => y.score - x.score).slice(0, 3)));
    }
    const cold = reps.flatMap((r) => r.cold.map((c) => ({ ...c, day: r.day })));
    const unt = reps.flatMap((r) => r.untouched.map((u) => ({ ...u, day: r.day })));
    return { last, tot, rows, sug, cold, unt, created: sum((r) => r.created_all), withTeam: sum((r) => r.assigned_all), coldN: sum((r) => r.cold_all),
      coldTeam: sum((r) => r.cold_team), ret: sum((r) => r.ret_all), given: sum((r) => r.given_in ?? 0), moved: sum((r) => r.moved_out ?? 0) };
  }, [reps, single]);

  const label = single ? (day ? dl(day) : "") : reps.length ? `${ds(reps[0].day)} – ${ds(reps[reps.length - 1].day)} · ${reps.length} day${reps.length > 1 ? "s" : ""}` : "";
  const names = (V?.last.watch_names ?? ["Reema Rawalia", "Rakesh", "Boota Sidhu", "Mannveer Singh"]);
  const namesTxt = names.slice(0, -1).join(", ") + " or " + names[names.length - 1];
  const cold = (V?.cold ?? []).filter((c) => !q || `${c.by} ${c.lead} ${c.note}`.toLowerCase().includes(q.toLowerCase()));
  const coldBy = useMemo(() => {
    const m: Record<string, number> = {};
    (V?.cold ?? []).forEach((c) => (m[c.by || "–"] = (m[c.by || "–"] ?? 0) + 1));
    return Object.entries(m).sort((x, y) => y[1] - x[1]);
  }, [V]);
  const tab = (k: Mode, t: string) => <button key={k} onClick={() => setMode(k)} className={"pill " + (mode === k ? "blue" : "grey")} style={{ cursor: "pointer", fontSize: 13, padding: "6px 12px" }}>{t}</button>;

  return (<>
    <div className="top"><div><h1>Marketing</h1>
      <div className="sub">Daily sales team lead report – the same data the marketing team gets by email at 9:31 AM (report day = yesterday).</div></div>
      <LiveBadge /></div>

    <div className="card" style={{ marginBottom: 16, display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>{tab("day", "One day")}{tab("month", "This month")}{tab("last", "Last month")}{tab("custom", "Custom")}</div>
      {mode === "day" && <select value={day} onChange={(e) => setDay(e.target.value)}>{days.map((d) => <option key={d} value={d}>{dl(d)}</option>)}</select>}
      {mode === "custom" && <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <input type="date" value={from} min={R.lastFrom} max={to} onChange={(e) => setFrom(e.target.value)} />
        <span className="sub">to</span>
        <input type="date" value={to} min={from} max={R.thisTo} onChange={(e) => setTo(e.target.value)} /></div>}
      <span className="sub" style={{ marginLeft: "auto" }}>{label}</span>
    </div>

    {err && <div className="card bad" style={{ marginBottom: 14 }}>{err}</div>}
    {!V && !err && <div className="card empty">{loading ? "Loading…" : "No data for this period yet."}</div>}
    {V && <>
      <div className="grid k6" style={{ marginBottom: 16 }}>
        {([["Leads created", V.created, ""], ["Leads with team", V.withTeam, ""], ["Marked cold", V.coldN, V.coldN ? "bad" : "good"],
          ["Retained (paid)", V.ret, V.ret ? "good" : ""], ["New leads untouched", V.unt.length, V.unt.length ? "bad" : "good"],
          ["Team members", V.rows.length, ""]] as [string, number, string][]).map(([l, v, c]) =>
          <div key={l} className="card kpi"><div className="l">{l}</div><div className={"v " + c}>{v}</div><div className="h">{label}</div></div>)}
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h2>By office</h2>
        <div className="tbl"><table><thead><tr><th className="l">Office</th><th>Created</th><th>With team</th><th>Cold</th><th>Retained</th></tr></thead>
          <tbody>{BR.map(([k, n]) => { const t = V.tot[k];
            return <tr key={k}><td className="l"><b>{n}</b></td><td>{t.created}</td><td>{t.assigned}</td><td className={t.cold ? "bad" : ""}>{t.cold}</td><td className={t.ret ? "good" : ""}>{t.ret}</td></tr>; })}
            <tr><td className="l"><b>All offices</b></td><td><b>{V.created}</b></td><td><b>{V.withTeam}</b></td><td><b>{V.coldN}</b></td><td><b>{V.ret}</b></td></tr></tbody></table></div>
        <div className="sub" style={{ marginTop: 8 }}>
          <b>Leads with team</b> = new leads now owned by a team member – includes {V.given} given to the team by others and leaves out {V.moved} the team created that moved out (e.g. made cold → Reema).
          {V.coldN > V.coldTeam && ` ${V.coldN - V.coldTeam} cold lead(s) were set by staff outside the sales roles (included in the cold list).`}</div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h2>⭐ Suggested for the best leads</h2>
        <div className="sub" style={{ marginBottom: 8 }}>Top 3 per branch. Rule: 5+ calls, at least half with a proper note (20+ characters), no current warning. Score = 40% note quality + 40% ROI + 20% calls.</div>
        {BR.some(([k]) => V.sug[k]?.length) ? <div className="tbl"><table><thead><tr><th>#</th><th className="l">Team member</th><th className="l">Branch</th><th>Calls</th><th>Proper notes</th><th>Retained</th><th>ROI</th><th>Score</th></tr></thead>
          <tbody>{BR.flatMap(([k, n]) => (V.sug[k] ?? []).map((s, i) => <tr key={k + s.id}><td><b>{i === 0 ? "⭐" : i + 1}</b></td>
            <td className="l"><b>{s.name}</b><div className="sub">{s.role}</div></td><td className="l">{n}</td><td>{s.calls}</td>
            <td><b>{s.noted}</b> <span className="sub">({s.calls ? Math.round((100 * s.noted) / s.calls) : 0}%)</span></td><td className="good">{s.ret_m}</td>
            <td><span className={"pill " + roiCls(s.roi)}>{s.roi}%</span></td><td>{s.score}</td></tr>))}</tbody></table></div>
          : <div className="bad">Nobody qualified in this period.</div>}
      </div>

      <div className={"card" + (V.unt.length ? " bad" : "")} style={{ marginBottom: 16 }}>
        <h2>New leads with no call and no note ({V.unt.length})</h2>
        <div className="sub" style={{ marginBottom: 8 }}>Created in this period and still on {namesTxt} the next morning.</div>
        {V.unt.length ? <div className="tbl"><table><thead><tr>{!single && <th className="l">Day</th>}<th className="l">Lead</th><th className="l">Phone</th><th className="l">Owner</th><th className="l">Source</th><th className="l">Office</th><th>Created</th></tr></thead>
          <tbody>{V.unt.map((u) => <tr key={u.day + u.id}>{!single && <td className="l">{ds(u.day)}</td>}<td className="l"><a href={CRM + u.id} target="_blank" rel="noreferrer"><b>{u.lead}</b></a></td>
            <td className="l">{tel(u.phone)}</td><td className="l">{u.owner}</td><td className="l">{u.source}</td><td className="l">{u.office}</td><td>{tm(u.created)}</td></tr>)}</tbody></table></div>
          : <div className="good">✓ Every new lead had a call or a note.</div>}
      </div>

      {BR.map(([k, n]) => {
        const num = (o: Row, key: keyof Row) => (o[key] as number) ?? 0;
        const P = V.rows.filter((p) => p.branch === k).sort((x, y) => (sort === "rank" ? x.rank - y.rank : sort === "name" || sort === "role"
          ? String(x[sort]).localeCompare(String(y[sort])) : num(y, sort) - num(x, sort)));
        if (!P.length) return null;
        const H = ({ k: key, t }: { k: keyof Row; t: string }) => <th style={{ cursor: "pointer", whiteSpace: "nowrap" }} onClick={() => setSort(key)}>{t}{sort === key ? " ▾" : ""}</th>;
        return <div key={k} className="card" style={{ marginBottom: 16 }}>
          <h2>{n} branch <span className="sub">· {P.length} team members · {single ? V.last.month_label : label}</span></h2>
          <div className="tbl"><table><thead><tr><H k="rank" t="Rank" /><th className="l">Name</th><th className="l">Role</th>
            <H k="created" t="Created" /><H k="withTeam" t="With team" /><H k="cold" t="Cold" /><H k="calls" t="Calls" /><H k="noted" t="Proper notes" />
            {single ? <><H k="owned_m" t="Owned (month)" /><H k="created_m" t="Created (month)" /><H k="ret_m" t="Retained (month)" /></> : <H k="ret" t="Retained" />}
            <H k="roi" t={single ? "ROI (month)" : "ROI"} /></tr></thead>
            <tbody>{P.map((p) => <tr key={p.id}><td><b>{p.rank === 1 ? "🏆 1" : p.rank}</b></td><td className="l"><b>{p.name}</b>{p.warning ? <span className="pill red" style={{ marginLeft: 6 }}>W{p.warning}</span> : null}</td><td className="l sub">{p.role}</td>
              <td>{p.created}</td><td>{p.withTeam}</td><td className={p.cold ? "bad" : ""}>{p.cold}</td><td>{p.calls}</td>
              <td>{p.noted} <span className="sub">{p.calls ? `(${Math.round((100 * p.noted) / p.calls)}%)` : ""}</span></td>
              {single ? <><td>{p.owned_m}</td><td>{p.created_m}</td><td className={p.ret_m ? "good" : ""}><b>{p.ret_m}</b></td></> : <td className={p.ret ? "good" : ""}><b>{p.ret}</b></td>}
              <td><span className={"pill " + roiCls(p.roi)}>{p.roi}%</span></td></tr>)}</tbody></table></div>
        </div>; })}
      <div className="sub" style={{ marginBottom: 16 }}>{single ? "ROI = retained (paid) this month ÷ leads the person created this month × 100." : "ROI = retained (paid) in this period ÷ leads the person created in this period × 100."} Rank: ROI, then retained, then leads created. Click a column to sort.</div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h2>Leads marked cold ({V.cold.length})</h2>
        <div style={{ margin: "6px 0 10px", display: "flex", flexWrap: "wrap", gap: 6 }}>{coldBy.map(([nm, c]) => <span key={nm} className="pill red">{nm}: {c}</span>)}</div>
        <input placeholder="Search member, lead or note…" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 320, marginBottom: 10 }} />
        <div className="tbl"><table><thead><tr><th className="l">Made cold by</th><th>{single ? "Time" : "When"}</th><th className="l">Office</th><th className="l">Lead</th><th className="l">Phone</th><th className="l">Last note</th></tr></thead>
          <tbody>{cold.map((c) => <tr key={c.day + c.id}><td className="l"><b>{c.by || "–"}</b></td><td style={{ whiteSpace: "nowrap" }}>{single ? "" : ds(c.day) + " "}{tm(c.at)}</td><td className="l">{c.office}</td>
            <td className="l"><a href={CRM + c.id} target="_blank" rel="noreferrer"><b>{c.lead}</b></a></td>
            <td className="l">{tel(c.phone)}</td>
            <td className="l" style={{ minWidth: 220 }}>{c.note || <span className="bad">No note</span>}</td></tr>)}</tbody></table></div>
        <div className="sub" style={{ marginTop: 8 }}>Cold leads move to Reema Rawalia by workflow – her job is to make them hot again and give them back to the team.</div>
      </div>
    </>}
  </>);
}
