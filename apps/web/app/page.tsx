"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import Filters from "@/components/Filters";
import Board from "@/components/Board";
import { Donut, Heatmap, CONTACT_COLORS } from "@/components/Charts";
import { LiveBadge, useLive } from "@/components/Shell";
import { useDash } from "@/components/useDash";
import { supabase } from "@/lib/supabase";
import Num from "@/components/Num";
import { CaseRow, loadCases, money } from "@/lib/data";
import { BRANCH_NAME, Day, Mix, addDays, daysBetween, loadDays, loadHourly, loadMix, mins, pct, today, totalsBy, emptyTotals } from "@/lib/data";

type Ev = { id: number; at: string; label: string; staff_id: string | null; module: string };
const ICON: Record<string, string> = { leads: "👤", calls: "📞", tasks: "✅", notes: "📝", deals: "💼" };

export default function Overview() {
  const d = useDash({ team: "Counselor", period: "month" });
  const { tick } = useLive();
  const ids = useMemo(() => new Set(d.shownAll.map((s) => s.id)), [d.shownAll]);   // totals incl. deactivated staff (23 Dec 2026)
  const per = useMemo(() => totalsBy(d.days, (x) => x.staff_id), [d.days]);
  const all = useMemo(() => totalsBy(d.days.filter((x) => ids.has(x.staff_id)), () => "all")["all"] ?? emptyTotals(), [d.days, ids]);
  const name = Object.fromEntries(d.staff.map((s) => [s.id, s.full_name]));
  const at = d.shown.reduce((a, s) => { const x = d.allTime[s.id]; if (x) { a.owned += x.leads_owned; a.created += x.leads_created; a.never += x.owned_never_contacted; a.open += x.open_tasks; } return a; }, { owned: 0, created: 0, never: 0, open: 0 });

  const [trend, setTrend] = useState<Day[]>([]);
  const single = d.range.from === d.range.to;
  const tFrom = single ? addDays(today(), -29) : d.range.from, tTo = single ? today() : d.range.to;
  useEffect(() => { loadDays(tFrom, tTo).then(setTrend).catch(() => {}); }, [tFrom, tTo, tick]);
  const trendRows = useMemo(() => {
    const by = totalsBy(trend.filter((x) => ids.has(x.staff_id)), (x) => x.day);
    return daysBetween(tFrom, tTo).map((day) => ({ day: day.slice(8) + "/" + day.slice(5, 7), Assigned: by[day]?.leads_assigned ?? 0,
      Created: by[day]?.leads_created ?? 0, "≤24h": by[day]?.leads_contacted_24h ?? 0, Calls: by[day]?.calls_made ?? 0 }));
  }, [trend, ids, tFrom, tTo]);

  const byBranch = useMemo(() => {
    const t = totalsBy(d.days, (x) => { const s = d.everyone.find((y) => y.id === x.staff_id); return s && (!d.f.team || s.team === d.f.team) ? s.branch : undefined; });   // incl. deactivated staff
    return Object.entries(BRANCH_NAME).map(([k, v]) => ({ name: v, Assigned: t[k]?.leads_assigned ?? 0, Created: t[k]?.leads_created ?? 0, Calls: t[k]?.calls_made ?? 0, Retained: t[k]?.retained ?? 0 }));
  }, [d.days, d.everyone, d.f.team]);

  const [mix, setMix] = useState<Mix[]>([]);
  useEffect(() => { loadMix(d.range.from, d.range.to).then(setMix).catch(() => {}); }, [d.range.from, d.range.to, tick]);
  const [hourly, setHourly] = useState<{ staff_id: string; hour: number; n: number }[]>([]);
  useEffect(() => { loadHourly(d.range.from, d.range.to).then(setHourly).catch(() => {}); }, [d.range.from, d.range.to, tick]);
  const heatRows = d.shown.map((s) => ({ name: s.full_name, href: `/user?id=${s.id}`, cells: Object.fromEntries(hourly.filter((h) => h.staff_id === s.id).map((h) => [h.hour, h.n])) }))
    .filter((r) => Object.keys(r.cells).length).sort((a, b) => Object.values(b.cells).reduce((x, y) => x + y, 0) - Object.values(a.cells).reduce((x, y) => x + y, 0));

  const [cases, setCases] = useState<CaseRow[]>([]);
  useEffect(() => { loadCases(d.range.from, d.range.to).then(setCases).catch(() => {}); }, [d.range.from, d.range.to, tick]);
  const oc = Object.fromEntries(cases.filter((x) => x.dim === "outcome").map((x) => [x.k1, x.deals]));
  const inr = cases.find((x) => x.dim === "currency" && x.k1 === "Indian Rupee");
  const refRate = (oc.Approved ?? 0) + (oc.Refused ?? 0) ? Math.round(((oc.Refused ?? 0) / ((oc.Approved ?? 0) + (oc.Refused ?? 0))) * 100) : null;
  const [feed, setFeed] = useState<Ev[]>([]);
  useEffect(() => { supabase.from("live_events").select("*").order("at", { ascending: false }).limit(50).then(({ data }) => setFeed((data ?? []) as Ev[])); }, [tick]);

  const attention = d.shown.map((s) => ({ s, o: d.open[s.id] })).filter((x) => x.o && (x.o.overdue_tasks + x.o.overdue_calls + x.o.untouched_leads_24h) > 0)
    .sort((a, b) => (b.o.untouched_leads_24h * 3 + b.o.overdue_tasks + b.o.overdue_calls) - (a.o.untouched_leads_24h * 3 + a.o.overdue_tasks + a.o.overdue_calls)).slice(0, 10);
  const rate = pct(all.leads_contacted_24h, all.leads_assigned);

  return (<>
    <div className="top"><div><h1>Overview</h1><div className="sub">{single ? d.range.from : `${d.range.from} → ${d.range.to}`} · India time (Canada staff in Canada time)</div></div><LiveBadge /></div>
    <Filters f={d.f} set={d.setF} />
    {d.err && <div className="card bad" style={{ marginBottom: 14 }}>{d.err}</div>}
    <div className="card hero" style={{ marginBottom: 14 }}>
      <div className="stat-row">
        <div><span className="l">All-time leads assigned</span><b><Num v={at.owned} /></b></div>
        <div><span className="l">All-time leads created</span><b><Num v={at.created} /></b></div>
        <div><span className="l">Never contacted (all time)</span><b style={{ color: "var(--red)" }}><Num v={at.never} /></b></div>
        <div><span className="l">Open tasks now</span><b><Num v={at.open} /></b></div>
        <div><span className="l">People shown</span><b><Num v={d.shown.length} /></b></div>
      </div>
    </div>
    <div className="grid k6" style={{ marginBottom: 14 }}>
      <Kpi l="Leads assigned" v={all.leads_assigned} h={`${all.leads_created} created by the team`} href="/leads" />
      <Kpi l="Contacted within 24h" v={rate === null ? "–" : rate + "%"} h={`${all.leads_untouched} never contacted`} tone={rate !== null && rate < 70 ? "bad" : "good"} />
      <Kpi l="Calls logged" v={all.calls_made} h={`${all.calls_connected} connected · ${mins(all.call_minutes)} talk · ${all.calls_scheduled} scheduled`} />
      <Kpi l="Notes added" v={all.notes} h={`${all.lead_updates} lead updates`} />
      <Kpi l="Tasks completed" v={all.tasks_completed} h={`${all.tasks_created} tasks created`} />
      <Kpi l="Clients retained" v={all.retained} h={`${all.deals_created} new deals`} tone="good" />
    </div>
    <div className="grid c4" style={{ marginBottom: 14 }}>
      <Link href="/revenue"><div className="card kpi"><div className="l">💰 Collected (INR, period)</div><div className="v good"><Num v={inr?.collected ?? 0} fmt={(n) => money(n)} /></div><div className="h">of {money(inr?.booked ?? 0)} booked · other currencies on Revenue</div></div></Link>
      <Link href="/cases"><div className="card kpi"><div className="l">✔ Approved / ✖ Refused</div><div className="v"><Num v={oc.Approved ?? 0} /> <span className="muted">/</span> <span className="bad"><Num v={oc.Refused ?? 0} /></span></div><div className="h">refusal rate {refRate ?? "–"}%</div></div></Link>
      <Link href="/cases"><div className="card kpi"><div className="l">⏸ Cases on hold</div><div className="v" style={{ color: "var(--amber)" }}><Num v={oc["On hold"] ?? 0} /></div><div className="h">{oc["In progress"] ?? 0} in progress</div></div></Link>
      <Link href="/ai"><div className="card kpi" style={{ background: "linear-gradient(135deg,#fff,#fdf1f3)" }}><div className="l">✦ Ask Surrey AI</div><div className="v" style={{ fontSize: 17, lineHeight: 1.3 }}>“Who needs help this week?”</div><div className="h">Ctrl + J anywhere</div></div></Link>
    </div>
    <div className="grid c2" style={{ marginBottom: 14 }}>
      <div className="card"><h2>Daily trend {single && <span className="sub">(last 30 days)</span>}</h2>
        <ResponsiveContainer width="100%" height={260}><AreaChart data={trendRows}>
          <defs>{[["a", "#2563eb"], ["c", "#c8102e"], ["g", "#059669"]].map(([k, c]) =>
            <linearGradient key={k} id={k} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={c} stopOpacity={0.25} /><stop offset="100%" stopColor={c} stopOpacity={0} /></linearGradient>)}</defs>
          <CartesianGrid stroke="#eee" vertical={false} /><XAxis dataKey="day" fontSize={11} /><YAxis fontSize={11} width={34} /><Tooltip /><Legend />
          <Area dataKey="Assigned" stroke="#2563eb" fill="url(#a)" strokeWidth={2} /><Area dataKey="≤24h" stroke="#059669" fill="url(#g)" strokeWidth={2} />
          <Area dataKey="Calls" stroke="#c8102e" fill="url(#c)" strokeWidth={2} /><Area dataKey="Created" stroke="#7c3aed" fill="none" strokeDasharray="4 3" strokeWidth={2} />
        </AreaChart></ResponsiveContainer></div>
      <div className="card"><h2>By branch</h2>
        <ResponsiveContainer width="100%" height={260}><BarChart data={byBranch}>
          <CartesianGrid stroke="#eee" vertical={false} /><XAxis dataKey="name" fontSize={11} /><YAxis fontSize={11} width={34} /><Tooltip /><Legend />
          <Bar dataKey="Assigned" fill="#2563eb" radius={[4, 4, 0, 0]} /><Bar dataKey="Created" fill="#7c3aed" radius={[4, 4, 0, 0]} />
          <Bar dataKey="Calls" fill="#c8102e" radius={[4, 4, 0, 0]} /><Bar dataKey="Retained" fill="#059669" radius={[4, 4, 0, 0]} />
        </BarChart></ResponsiveContainer></div>
    </div>
    <div className="grid c3" style={{ marginBottom: 14 }}>
      <div className="card"><h2>How fast leads were contacted</h2><Donut data={mix.filter((m) => m.dim === "contact")} colors={CONTACT_COLORS} /></div>
      <div className="card"><h2>Where leads came from</h2><Donut data={mix.filter((m) => m.dim === "source")} /></div>
      <div className="card"><h2>Lead status</h2><Donut data={mix.filter((m) => m.dim === "status")} /></div>
    </div>
    <div className="card" style={{ marginBottom: 14 }}>
      <div className="top" style={{ marginBottom: 6 }}><h2 style={{ margin: 0 }}>Leaderboard</h2><Link href="/leaderboard" className="sub">Full leaderboard with all-time totals →</Link></div>
      <Board staff={d.shown} totals={per} open={d.open} allTime={d.allTime} limit={10} />
    </div>
    <div className="card" style={{ marginBottom: 14 }}><h2>When the team works in Zoho <span className="sub">(actions per hour)</span></h2><Heatmap rows={heatRows} /></div>
    <div className="grid c2">
      <div className="card"><h2>Needs attention now</h2>
        {attention.length ? attention.map(({ s, o }) => (
          <div key={s.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "7px 0", borderBottom: "1px solid var(--line)" }}>
            <Link href={`/user?id=${s.id}`}><b>{s.full_name}</b> <span className="sub">{BRANCH_NAME[s.branch]}</span></Link>
            <span style={{ display: "flex", gap: 4, flexWrap: "wrap", justifyContent: "end" }}>
              {o.untouched_leads_24h > 0 && <span className="pill red">{o.untouched_leads_24h} leads &gt;24h</span>}
              {o.overdue_tasks > 0 && <span className="pill amber">{o.overdue_tasks} tasks</span>}
              {o.overdue_calls > 0 && <span className="pill amber">{o.overdue_calls} calls</span>}</span>
          </div>)) : <div className="empty">Nothing overdue 🎉</div>}
      </div>
      <div className="card"><h2>Live activity</h2>
        <div className="feed">{feed.length ? feed.map((e) => (
          <div key={e.id}><time>{new Date(e.at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })}</time>
            <span>{ICON[e.module] ?? "•"} <b>{e.staff_id ? name[e.staff_id] ?? "—" : "—"}</b> · {e.label}</span></div>)) : <div className="empty">New activity appears here as it happens.</div>}</div>
      </div>
    </div>
  </>);
}

function Kpi({ l, v, h, tone, href }: { l: string; v: number | string; h?: string; tone?: "good" | "bad"; href?: string }) {
  const body = <div className="card kpi"><div className="l">{l}</div><div className={"v " + (tone ?? "")}>{typeof v === "number" ? <Num v={v} /> : v}</div>{h && <div className="h">{h}</div>}</div>;
  return href ? <Link href={href}>{body}</Link> : body;
}
