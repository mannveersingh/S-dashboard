"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Filters from "@/components/Filters";
import { LiveBadge, useLive } from "@/components/Shell";
import { useDash } from "@/components/useDash";
import { Branch, Totals, emptyTotals, loadBranches, loadDays, mins, pct, score, today, totalsBy } from "@/lib/data";

export default function Branches() {
  const d = useDash({ period: "month" });
  const { tick } = useLive();
  const [br, setBr] = useState<Branch[]>([]);
  const [mtd, setMtd] = useState<Record<string, number>>({});
  useEffect(() => { loadBranches().then(setBr).catch(() => {}); }, []);
  useEffect(() => { // month-to-date retained vs target, always
    const t = today();
    loadDays(t.slice(0, 8) + "01", t).then((rows) => {
      const m: Record<string, number> = {};
      rows.forEach((r) => { const s = d.everyone.find((x) => x.id === r.staff_id); if (s) m[s.branch] = (m[s.branch] ?? 0) + r.retained; });   // incl. deactivated staff
      setMtd(m);
    }).catch(() => {});
  }, [d.everyone, tick]);
  const staffOf = (code: string) => d.staff.filter((s) => s.branch === code && (!d.f.team || s.team === d.f.team));
  const per = useMemo(() => totalsBy(d.days, (x) => x.staff_id), [d.days]);
  return (<>
    <div className="top"><div><h1>Branches</h1><div className="sub">Ludhiana · Karnal · Surrey (Canada)</div></div><LiveBadge /></div>
    <Filters f={{ ...d.f, branch: "" }} set={(f) => d.setF({ ...f, branch: "" })} />
    <div className="grid c3">{br.map((b) => {
      const people = staffOf(b.code);
      const all = d.everyone.filter((s) => s.branch === b.code && (!d.f.team || s.team === d.f.team));   // totals incl. former staff
      const t: Totals = all.reduce((acc, s) => { const x = per[s.id]; if (x) (Object.keys(acc) as (keyof Totals)[]).forEach((k) => (acc[k] += x[k])); return acc; }, emptyTotals());
      const rate = pct(t.leads_contacted_24h, t.leads_assigned); const got = mtd[b.code] ?? 0; const p = Math.min(100, pct(got, b.monthly_target) ?? 0);
      const top = [...people].sort((a, c) => score(per[c.id] ?? emptyTotals(), d.open[c.id]) - score(per[a.id] ?? emptyTotals(), d.open[a.id])).slice(0, 5);
      const mgr = d.staff.find((s) => s.id === b.manager_id);
      return (<div className="card" key={b.code}>
        <h2>{b.name}</h2><div className="sub">Manager: {mgr?.full_name ?? "—"} · {people.length} people</div>
        <div style={{ margin: "14px 0 6px", display: "flex", justifyContent: "space-between" }}><b>Retained this month</b><span><b>{got}</b> / {b.monthly_target}</span></div>
        <div className="bar"><i style={{ width: p + "%" }} /></div>
        <table style={{ marginTop: 14 }}><tbody>
          <tr><td>Leads received</td><td><b>{t.leads_assigned}</b></td></tr>
          <tr><td>Contacted within 24h</td><td><b>{rate === null ? "–" : rate + "%"}</b></td></tr>
          <tr><td>Never contacted</td><td className={t.leads_untouched ? "bad" : ""}>{t.leads_untouched}</td></tr>
          <tr><td>Calls made / talk time</td><td>{t.calls_made} · {mins(t.call_minutes)}</td></tr>
          <tr><td>Tasks completed</td><td>{t.tasks_completed}</td></tr>
          <tr><td>Retained (period)</td><td className="good">{t.retained}</td></tr>
        </tbody></table>
        <h2 style={{ marginTop: 16 }}>Top 5</h2>
        {top.map((s, i) => <div key={s.id} style={{ padding: "4px 0" }}><span className="rank">{i + 1}</span><Link href={`/user?id=${s.id}`}>{s.full_name}</Link> <span className="sub">{s.team}</span></div>)}
      </div>);
    })}</div>
  </>);
}
