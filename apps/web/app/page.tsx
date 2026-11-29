"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import Filters from "@/components/Filters";
import Board from "@/components/Board";
import { LiveBadge, useLive } from "@/components/Shell";
import { useDash } from "@/components/useDash";
import { supabase } from "@/lib/supabase";
import { BRANCH_NAME, Day, addDays, daysBetween, loadDays, mins, pct, today, totalsBy, emptyTotals } from "@/lib/data";

type Ev = { id: number; at: string; label: string; staff_id: string | null; module: string };

export default function Overview() {
  const d = useDash({ team: "Counselor" });
  const { tick } = useLive();
  const ids = new Set(d.shown.map((s) => s.id));
  const per = useMemo(() => totalsBy(d.days, (x) => x.staff_id), [d.days]);
  const all = useMemo(() => totalsBy(d.days.filter((x) => ids.has(x.staff_id)), () => "all")["all"] ?? emptyTotals(), [d.days, d.shown]);
  const name = Object.fromEntries(d.staff.map((s) => [s.id, s.full_name]));

  // 14-day trend (or the selected range if longer)
  const [trend, setTrend] = useState<Day[]>([]);
  const tFrom = d.range.from === d.range.to ? addDays(today(), -13) : d.range.from;
  const tTo = d.range.from === d.range.to ? today() : d.range.to;
  useEffect(() => { loadDays(tFrom, tTo).then(setTrend).catch(() => {}); }, [tFrom, tTo, tick]);
  const trendRows = useMemo(() => {
    const by = totalsBy(trend.filter((x) => ids.has(x.staff_id)), (x) => x.day);
    return daysBetween(tFrom, tTo).map((day) => ({ day: day.slice(5), Leads: by[day]?.leads_assigned ?? 0,
      "Contacted ≤24h": by[day]?.leads_contacted_24h ?? 0, Calls: by[day]?.calls_made ?? 0, Retained: by[day]?.retained ?? 0 }));
  }, [trend, d.shown, tFrom, tTo]);

  const byBranch = useMemo(() => {
    const t = totalsBy(d.days, (x) => { const s = d.staff.find((y) => y.id === x.staff_id); return s && (!d.f.team || s.team === d.f.team) ? s.branch : undefined; });
    return Object.entries(BRANCH_NAME).map(([k, v]) => ({ name: v, Leads: t[k]?.leads_assigned ?? 0, Calls: t[k]?.calls_made ?? 0, Retained: t[k]?.retained ?? 0 }));
  }, [d.days, d.staff, d.f.team]);

  const [feed, setFeed] = useState<Ev[]>([]);
  useEffect(() => { supabase.from("live_events").select("*").order("at", { ascending: false }).limit(40).then(({ data }) => setFeed((data ?? []) as Ev[])); }, [tick]);

  const attention = d.shown.map((s) => ({ s, o: d.open[s.id] })).filter((x) => x.o && (x.o.overdue_tasks + x.o.overdue_calls + x.o.untouched_leads_24h) > 0)
    .sort((a, b) => (b.o.untouched_leads_24h * 3 + b.o.overdue_tasks + b.o.overdue_calls) - (a.o.untouched_leads_24h * 3 + a.o.overdue_tasks + a.o.overdue_calls)).slice(0, 8);
  const rate = pct(all.leads_contacted_24h, all.leads_assigned);

  return (<>
    <div className="top"><div><h1>Overview</h1><div className="sub">{d.range.from === d.range.to ? d.range.from : `${d.range.from} → ${d.range.to}`} · India time (Canada staff counted in Canada time)</div></div><LiveBadge /></div>
    <Filters f={d.f} set={d.setF} />
    {d.err && <div className="card bad" style={{ marginBottom: 14 }}>{d.err}</div>}
    <div className="grid k6" style={{ marginBottom: 14 }}>
      <Kpi l="Leads received" v={all.leads_assigned} h={`${all.leads_created} created by staff`} />
      <Kpi l="Contacted within 24h" v={rate === null ? "–" : rate + "%"} h={`${all.leads_untouched} never contacted`} />
      <Kpi l="Calls made" v={all.calls_made} h={`${mins(all.call_minutes)} talk time`} />
      <Kpi l="Calls scheduled" v={all.calls_scheduled} h={`${all.calls_missed} missed`} />
      <Kpi l="Tasks completed" v={all.tasks_completed} h={`${all.notes} notes added`} />
      <Kpi l="Clients retained" v={all.retained} h={`${all.deals_created} new deals`} />
    </div>
    <div className="grid c2" style={{ marginBottom: 14 }}>
      <div className="card"><h2>Daily trend</h2>
        <ResponsiveContainer width="100%" height={240}><LineChart data={trendRows}>
          <CartesianGrid stroke="#eee" vertical={false} /><XAxis dataKey="day" fontSize={11} /><YAxis fontSize={11} width={34} /><Tooltip /><Legend />
          <Line dataKey="Leads" stroke="#14171c" strokeWidth={2} dot={false} /><Line dataKey="Contacted ≤24h" stroke="#15803d" strokeWidth={2} dot={false} />
          <Line dataKey="Calls" stroke="#C8102E" strokeWidth={2} dot={false} /><Line dataKey="Retained" stroke="#1d4ed8" strokeWidth={2} dot={false} />
        </LineChart></ResponsiveContainer></div>
      <div className="card"><h2>By branch</h2>
        <ResponsiveContainer width="100%" height={240}><BarChart data={byBranch}>
          <CartesianGrid stroke="#eee" vertical={false} /><XAxis dataKey="name" fontSize={11} /><YAxis fontSize={11} width={34} /><Tooltip /><Legend />
          <Bar dataKey="Leads" fill="#14171c" radius={[4, 4, 0, 0]} /><Bar dataKey="Calls" fill="#C8102E" radius={[4, 4, 0, 0]} /><Bar dataKey="Retained" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
        </BarChart></ResponsiveContainer></div>
    </div>
    <div className="grid c2" style={{ marginBottom: 14 }}>
      <div className="card"><div className="top" style={{ marginBottom: 6 }}><h2 style={{ margin: 0 }}>Top performers</h2><Link href="/leaderboard" className="sub">Full leaderboard →</Link></div>
        <Board staff={d.shown} totals={per} open={d.open} limit={8} /></div>
      <div className="grid" style={{ alignContent: "start" }}>
        <div className="card"><h2>Needs attention now</h2>
          {attention.length ? attention.map(({ s, o }) => (
            <div key={s.id} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid var(--line)" }}>
              <Link href={`/user?id=${s.id}`}><b>{s.full_name}</b> <span className="sub">{BRANCH_NAME[s.branch]}</span></Link>
              <span>{o.untouched_leads_24h > 0 && <span className="pill red">{o.untouched_leads_24h} leads &gt;24h</span>}{" "}
                {o.overdue_tasks > 0 && <span className="pill amber">{o.overdue_tasks} tasks</span>}{" "}
                {o.overdue_calls > 0 && <span className="pill amber">{o.overdue_calls} calls</span>}</span>
            </div>)) : <div className="empty">Nothing overdue 🎉</div>}
        </div>
        <div className="card"><h2>Live activity</h2>
          <div className="feed">{feed.length ? feed.map((e) => (
            <div key={e.id}><time>{new Date(e.at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })}</time>
              <span><b>{e.staff_id ? name[e.staff_id] ?? "—" : "—"}</b> · {e.label}</span></div>)) : <div className="empty">Waiting for the first sync…</div>}</div>
        </div>
      </div>
    </div>
  </>);
}

function Kpi({ l, v, h }: { l: string; v: number | string; h?: string }) {
  return <div className="card kpi"><div className="l">{l}</div><div className="v">{v}</div>{h && <div className="h">{h}</div>}</div>;
}
