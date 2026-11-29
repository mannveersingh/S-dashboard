"use client";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, PolarAngleAxis, PolarGrid, Radar, RadarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import Filters from "@/components/Filters";
import { LiveBadge } from "@/components/Shell";
import { useDash } from "@/components/useDash";
import { PALETTE, emptyTotals, mins, pct, score, totalsBy } from "@/lib/data";

const M: [string, (t: any) => number, (t: any) => string | number][] = [
  ["Leads assigned", (t) => t.leads_assigned, (t) => t.leads_assigned], ["Leads created", (t) => t.leads_created, (t) => t.leads_created],
  ["Contacted ≤24h %", (t) => pct(t.leads_contacted_24h, t.leads_assigned) ?? 0, (t) => (pct(t.leads_contacted_24h, t.leads_assigned) ?? "–") + "%"],
  ["Never contacted", (t) => t.leads_untouched, (t) => t.leads_untouched], ["Calls made", (t) => t.calls_made, (t) => t.calls_made],
  ["Talk time", (t) => t.call_minutes, (t) => mins(t.call_minutes)], ["Calls scheduled", (t) => t.calls_scheduled, (t) => t.calls_scheduled],
  ["Notes", (t) => t.notes, (t) => t.notes], ["Tasks completed", (t) => t.tasks_completed, (t) => t.tasks_completed],
  ["Deals created", (t) => t.deals_created, (t) => t.deals_created], ["Retained", (t) => t.retained, (t) => t.retained],
  ["Active in CRM", (t) => t.active_minutes, (t) => mins(t.active_minutes)],
];
export default function Compare() {
  const d = useDash({ period: "month", team: "Counselor" });
  const [pick, setPick] = useState<string[]>([]);
  const per = useMemo(() => totalsBy(d.days, (x) => x.staff_id), [d.days]);
  const chosen = (pick.length ? pick : d.shown.slice().sort((a, b) => score(per[b.id] ?? emptyTotals()) - score(per[a.id] ?? emptyTotals())).slice(0, 3).map((s) => s.id))
    .map((id) => d.staff.find((s) => s.id === id)!).filter(Boolean);
  const radar = ["Leads assigned", "Contacted ≤24h %", "Calls made", "Notes", "Tasks completed", "Retained", "Active in CRM"].map((m) => {
    const f = M.find((x) => x[0] === m)![1]; const max = Math.max(1, ...d.shown.map((s) => f(per[s.id] ?? emptyTotals())));
    return { m, ...Object.fromEntries(chosen.map((s) => [s.full_name, Math.round((f(per[s.id] ?? emptyTotals()) / max) * 100)])) };
  });
  const bars = ["Leads assigned", "Leads created", "Calls made", "Notes", "Tasks completed"].map((m) => { const f = M.find((x) => x[0] === m)![1];
    return { m, ...Object.fromEntries(chosen.map((s) => [s.full_name, f(per[s.id] ?? emptyTotals())])) }; });
  return (<>
    <div className="top"><div><h1>Compare</h1><div className="sub">Pick up to 4 people · radar shows each one against the best in the filter (100 = best)</div></div><LiveBadge /></div>
    <Filters f={d.f} set={d.setF} />
    <div className="filters">{[0, 1, 2, 3].map((i) => <select key={i} value={chosen[i]?.id ?? ""} onChange={(e) => { const p = chosen.map((s) => s.id); p[i] = e.target.value; setPick(p.filter(Boolean)); }}>
      <option value="">— person {i + 1} —</option>{d.shown.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select>)}</div>
    <div className="grid c2" style={{ marginBottom: 14 }}>
      <div className="card"><h2>Strengths</h2><ResponsiveContainer width="100%" height={320}><RadarChart data={radar}><PolarGrid /><PolarAngleAxis dataKey="m" fontSize={11} />
        {chosen.map((s, i) => <Radar key={s.id} name={s.full_name} dataKey={s.full_name} stroke={PALETTE[i]} fill={PALETTE[i]} fillOpacity={0.15} />)}<Legend /><Tooltip /></RadarChart></ResponsiveContainer></div>
      <div className="card"><h2>Side by side</h2><ResponsiveContainer width="100%" height={320}><BarChart data={bars}><CartesianGrid stroke="#eee" vertical={false} /><XAxis dataKey="m" fontSize={11} /><YAxis fontSize={11} width={34} /><Tooltip /><Legend />
        {chosen.map((s, i) => <Bar key={s.id} dataKey={s.full_name} fill={PALETTE[i]} radius={[4, 4, 0, 0]} />)}</BarChart></ResponsiveContainer></div>
    </div>
    <div className="card tbl"><table><thead><tr><th className="l">Measure</th>{chosen.map((s) => <th key={s.id}>{s.full_name}</th>)}</tr></thead>
      <tbody>{[...M, ["Score", (t: any) => 0, (t: any) => t.__score] as any].map(([l, v, f]: any) => {
        const vals = chosen.map((s) => { const t: any = { ...(per[s.id] ?? emptyTotals()), __score: score(per[s.id] ?? emptyTotals(), d.open[s.id]) }; return { s, t, n: l === "Score" ? t.__score : v(t) }; });
        const best = Math.max(...vals.map((x) => x.n)); const worstIsGood = l === "Never contacted";
        return <tr key={l}><td className="l">{l}</td>{vals.map(({ s, t, n }) => <td key={s.id} className={vals.length > 1 && n === (worstIsGood ? Math.min(...vals.map((x) => x.n)) : best) && n ? "good" : ""}>{f(t)}</td>)}</tr>; })}</tbody></table></div>
  </>);
}
