"use client";
import { useMemo } from "react";
import Filters from "@/components/Filters";
import Board from "@/components/Board";
import { LiveBadge } from "@/components/Shell";
import { useDash } from "@/components/useDash";
import { TEAMS, totalsBy } from "@/lib/data";

export default function Teams() {
  const d = useDash({ period: "week" });
  const per = useMemo(() => totalsBy(d.days, (x) => x.staff_id), [d.days]);
  return (<>
    <div className="top"><div><h1>Teams & roles</h1><div className="sub">Counselors, branch managers, marketing, filing head, filing team, accounts, front desk</div></div><LiveBadge /></div>
    <Filters f={d.f} set={d.setF} hideTeam />
    {TEAMS.map((t) => { const people = d.shown.filter((s) => s.team === t); if (!people.length) return null;
      return <div className="card" key={t} style={{ marginBottom: 14 }}><h2>{t} <span className="sub">({people.length})</span></h2><Board staff={people} totals={per} open={d.open} allTime={d.allTime} /></div>; })}
  </>);
}
