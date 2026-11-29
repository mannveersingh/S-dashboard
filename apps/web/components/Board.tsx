"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { AllTime, BRANCH_NAME, Open, Staff, Totals, downloadCsv, emptyTotals, mins, pct, score } from "@/lib/data";

type Row = { s: Staff; t: Totals; o?: Open; a?: AllTime; score: number; rate: number | null };
type Col = { k: string; l: string; v: (r: Row) => number; r?: (r: Row) => React.ReactNode; g?: string; all?: boolean };
const n = (x?: number) => x ?? 0;
const COLS: Col[] = [
  { k: "score", l: "Score", v: (r) => r.score, r: (r) => <b>{r.score}</b> },
  { k: "leads", l: "Assigned", g: "Leads (period)", v: (r) => r.t.leads_assigned },
  { k: "lcreated", l: "Created", g: "Leads (period)", v: (r) => r.t.leads_created },
  { k: "rate", l: "≤24h", g: "Leads (period)", v: (r) => r.rate ?? -1, r: (r) => r.rate === null ? <span className="muted">–</span> :
    <span className={r.rate >= 90 ? "good" : r.rate < 60 ? "bad" : ""}>{r.rate}%</span> },
  { k: "untouched", l: "Never", g: "Leads (period)", v: (r) => r.t.leads_untouched, r: (r) => r.t.leads_untouched ? <span className="bad">{r.t.leads_untouched}</span> : 0 },
  { k: "calls", l: "Logged", g: "Calls", v: (r) => r.t.calls_made },
  { k: "conn", l: "Connected", g: "Calls", v: (r) => r.t.calls_connected },
  { k: "talk", l: "Talk", g: "Calls", v: (r) => r.t.call_minutes, r: (r) => mins(r.t.call_minutes) },
  { k: "sched", l: "Sched.", g: "Calls", v: (r) => r.t.calls_scheduled },
  { k: "notes", l: "Notes", g: "Work", v: (r) => r.t.notes },
  { k: "tdone", l: "Tasks done", g: "Work", v: (r) => r.t.tasks_completed },
  { k: "tnew", l: "Tasks made", g: "Work", v: (r) => r.t.tasks_created },
  { k: "deals", l: "Deals", g: "Sales", v: (r) => r.t.deals_created },
  { k: "ret", l: "Retained", g: "Sales", v: (r) => r.t.retained, r: (r) => r.t.retained ? <span className="good">{r.t.retained}</span> : 0 },
  { k: "over", l: "Overdue now", g: "Pending", v: (r) => n(r.o?.overdue_tasks) + n(r.o?.overdue_calls),
    r: (r) => { const x = n(r.o?.overdue_tasks) + n(r.o?.overdue_calls); return x ? <span className="bad">{x}</span> : 0; } },
  { k: "active", l: "Active", g: "Time", v: (r) => r.t.active_minutes, r: (r) => mins(r.t.active_minutes) },
  { k: "aowned", l: "Assigned", g: "All time", all: true, v: (r) => n(r.a?.leads_owned), r: (r) => n(r.a?.leads_owned).toLocaleString() },
  { k: "acreated", l: "Created", g: "All time", all: true, v: (r) => n(r.a?.leads_created), r: (r) => n(r.a?.leads_created).toLocaleString() },
  { k: "anever", l: "Never contacted", g: "All time", all: true, v: (r) => n(r.a?.owned_never_contacted),
    r: (r) => n(r.a?.owned_never_contacted) ? <span className="bad">{n(r.a?.owned_never_contacted).toLocaleString()}</span> : 0 },
  { k: "aret", l: "Retained", g: "All time", all: true, v: (r) => n(r.a?.retained_total) },
];

export default function Board({ staff, totals, open, allTime, limit, compact }:
  { staff: Staff[]; totals: Record<string, Totals>; open: Record<string, Open>; allTime?: Record<string, AllTime>; limit?: number; compact?: boolean }) {
  const [sort, setSort] = useState("score"); const [asc, setAsc] = useState(false);
  const cols = COLS.filter((c) => (!c.all || allTime) && (!compact || ["score", "leads", "lcreated", "rate", "calls", "tdone", "ret"].includes(c.k)));
  const rows = useMemo(() => {
    const r: Row[] = staff.map((s) => { const t = totals[s.id] ?? emptyTotals(); const o = open[s.id];
      return { s, t, o, a: allTime?.[s.id], score: score(t, o), rate: pct(t.leads_contacted_24h, t.leads_assigned) }; });
    const col = COLS.find((c) => c.k === sort)!;
    r.sort((a, b) => (asc ? col.v(a) - col.v(b) : col.v(b) - col.v(a)));
    return limit ? r.slice(0, limit) : r;
  }, [staff, totals, open, allTime, sort, asc, limit]);
  if (!staff.length) return <div className="empty">No staff for this filter.</div>;
  const groups: { g: string; span: number }[] = [];
  cols.forEach((c) => { const g = c.g ?? ""; const last = groups[groups.length - 1]; if (last && last.g === g) last.span++; else groups.push({ g, span: 1 }); });
  const exportCsv = () => downloadCsv("leaderboard", rows.map((r, i) => ({ Rank: i + 1, Name: r.s.full_name, Role: r.s.team, Branch: BRANCH_NAME[r.s.branch],
    ...Object.fromEntries(cols.map((c) => [`${c.g ? c.g + " – " : ""}${c.l}`, c.k === "rate" ? (r.rate ?? "") : c.v(r)])) })));
  return (<>
    {!compact && <div style={{ textAlign: "right", marginBottom: 6 }}><button className="btn ghost" onClick={exportCsv}>⬇ Export CSV</button></div>}
    <div className="tbl"><table>
      <thead>
        {!compact && <tr className="grp"><th className="l" />{groups.map((g, i) => <th key={i} colSpan={g.span} style={{ textAlign: "center" }}>{g.g}</th>)}</tr>}
        <tr><th className="l">Team member</th>{cols.map((c) =>
          <th key={c.k} onClick={() => (sort === c.k ? setAsc(!asc) : (setSort(c.k), setAsc(false)))}>{c.l}{sort === c.k ? (asc ? " ↑" : " ↓") : ""}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => (
        <tr key={r.s.id}>
          <td className="l"><span className={"rank" + (sort === "score" && !asc ? (i === 0 ? " g" : i === 1 ? " s" : i === 2 ? " b" : "") : "")}>{i + 1}</span>
            <Link href={`/user?id=${r.s.id}`}><b>{r.s.full_name}</b></Link>
            <div className="sub" style={{ marginLeft: 30 }}>{r.s.team} · {BRANCH_NAME[r.s.branch] ?? r.s.branch}
              {r.s.warning_level > 0 && <span className="pill red" style={{ marginLeft: 6 }}>Warning {r.s.warning_level}</span>}</div></td>
          {cols.map((c) => <td key={c.k}>{c.r ? c.r(r) : c.v(r)}</td>)}
        </tr>))}</tbody>
    </table></div></>);
}
