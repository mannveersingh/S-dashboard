"use client";
import { useMemo } from "react";
import Filters from "@/components/Filters";
import Board from "@/components/Board";
import { LiveBadge } from "@/components/Shell";
import { useDash } from "@/components/useDash";
import { SCORE_RULES, totalsBy } from "@/lib/data";

export default function Leaderboard() {
  const d = useDash({ team: "Counselor", period: "month" });
  const per = useMemo(() => totalsBy(d.days, (x) => x.staff_id), [d.days]);
  return (<>
    <div className="top"><div><h1>Leaderboard</h1><div className="sub">Click any column to sort · click a name for full detail</div></div><LiveBadge /></div>
    <Filters f={d.f} set={d.setF} />
    <div className="card" style={{ marginBottom: 14 }}><Board staff={d.shown} totals={per} open={d.open} allTime={d.allTime} /></div>
    <div className="card"><h2>How the score works</h2>
      <div className="grid c3">{SCORE_RULES.map(([a, b]) => <div key={a}><b>{b}</b> <span className="muted">{a}</span></div>)}</div>
      <p className="sub">“Active in CRM” = time between actions in Zoho (leads, calls, notes, tasks, deals), joining actions less than 15 minutes apart. It shows real CRM work, not login time.</p>
    </div>
  </>);
}
