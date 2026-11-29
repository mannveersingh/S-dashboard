"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { BRANCH_NAME, Open, Staff, Totals, emptyTotals, mins, pct, score } from "@/lib/data";

type Row = { s: Staff; t: Totals; o?: Open; score: number; rate: number | null };
const COLS: [string, string, (r: Row) => number | string | null, ((r: Row) => React.ReactNode)?][] = [
  ["score", "Score", (r) => r.score, (r) => <b>{r.score}</b>],
  ["leads", "Leads in", (r) => r.t.leads_assigned],
  ["rate", "≤24h contact", (r) => r.rate ?? -1, (r) => r.rate === null ? <span className="muted">–</span> :
    <span className={r.rate >= 90 ? "good" : r.rate < 60 ? "bad" : ""}>{r.rate}%</span>],
  ["untouched", "Never contacted", (r) => r.t.leads_untouched, (r) => r.t.leads_untouched ? <span className="bad">{r.t.leads_untouched}</span> : 0],
  ["calls", "Calls", (r) => r.t.calls_made],
  ["talk", "Talk time", (r) => r.t.call_minutes, (r) => mins(r.t.call_minutes)],
  ["sched", "Calls sched.", (r) => r.t.calls_scheduled],
  ["notes", "Notes", (r) => r.t.notes],
  ["tdone", "Tasks done", (r) => r.t.tasks_completed],
  ["tnew", "Tasks made", (r) => r.t.tasks_created],
  ["deals", "Deals", (r) => r.t.deals_created],
  ["ret", "Retained", (r) => r.t.retained, (r) => r.t.retained ? <span className="good">{r.t.retained}</span> : 0],
  ["over", "Overdue now", (r) => (r.o?.overdue_tasks ?? 0) + (r.o?.overdue_calls ?? 0),
    (r) => { const n = (r.o?.overdue_tasks ?? 0) + (r.o?.overdue_calls ?? 0); return n ? <span className="bad">{n}</span> : 0; }],
  ["active", "Active in CRM", (r) => r.t.active_minutes, (r) => mins(r.t.active_minutes)],
];

export default function Board({ staff, totals, open, limit }: { staff: Staff[]; totals: Record<string, Totals>; open: Record<string, Open>; limit?: number }) {
  const [sort, setSort] = useState("score"); const [asc, setAsc] = useState(false);
  const rows = useMemo(() => {
    const r: Row[] = staff.map((s) => { const t = totals[s.id] ?? emptyTotals(); const o = open[s.id];
      return { s, t, o, score: score(t, o), rate: pct(t.leads_contacted_24h, t.leads_assigned) }; });
    const col = COLS.find((c) => c[0] === sort)!;
    r.sort((a, b) => { const x = col[2](a) as number, y = col[2](b) as number; return asc ? x - y : y - x; });
    return limit ? r.slice(0, limit) : r;
  }, [staff, totals, open, sort, asc, limit]);
  if (!staff.length) return <div className="empty">No staff for this filter.</div>;
  return (
    <div className="tbl"><table>
      <thead><tr><th className="l">Team member</th>{COLS.map(([k, l]) =>
        <th key={k} onClick={() => (sort === k ? setAsc(!asc) : (setSort(k), setAsc(false)))}>{l}{sort === k ? (asc ? " ↑" : " ↓") : ""}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => (
        <tr key={r.s.id}>
          <td className="l"><span className={"rank" + (sort === "score" && !asc ? (i === 0 ? " g" : i === 1 ? " s" : i === 2 ? " b" : "") : "")}>{i + 1}</span>
            <Link href={`/user?id=${r.s.id}`}><b>{r.s.full_name}</b></Link>
            <div className="sub" style={{ marginLeft: 30 }}>{r.s.team} · {BRANCH_NAME[r.s.branch] ?? r.s.branch}
              {r.s.warning_level > 0 && <span className="pill red" style={{ marginLeft: 6 }}>Warning {r.s.warning_level}</span>}</div></td>
          {COLS.map(([k, , v, render]) => <td key={k}>{render ? render(r) : (v(r) as any)}</td>)}
        </tr>))}</tbody>
    </table></div>
  );
}
