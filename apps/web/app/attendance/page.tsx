"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import Filters from "@/components/Filters";
import { LiveBadge, useLive } from "@/components/Shell";
import { useDash } from "@/components/useDash";
import { supabase } from "@/lib/supabase";
import { localAttendance } from "@/lib/attendance";
import { BRANCH_NAME, daysBetween, fetchAll, mins } from "@/lib/data";

export default function Attendance() {
  const d = useDash({ period: "week" });
  const { tick } = useLive();
  const [att, setAtt] = useState<Record<string, any>>({});
  useEffect(() => { fetchAll<any>((x, y) => supabase.from("attendance").select("email,day,status,first_in,last_out,total_hours,late_in,early_out,shift_start:raw->>ShiftStartTime,shift_end:raw->>ShiftEndTime").gte("day", d.range.from).lte("day", d.range.to).order("day").order("email").range(x, y))
    .then((data) => setAtt(Object.fromEntries(data.map((a: any) => [a.email + "|" + a.day, a])))).catch(() => {}); }, [d.range.from, d.range.to, tick]);
  const act = Object.fromEntries(d.days.map((x) => [x.staff_id + "|" + x.day, x.active_minutes]));
  const days = daysBetween(d.range.from, d.range.to).slice(-14);
  const HIDE = new Set(["1126240000001327001"]);   // Mannveer Singh – not shown on attendance
  const people = d.shown.filter((s) => !HIDE.has(s.id));
  return (<>
    <div className="top"><div><h1>Attendance & active time</h1><div className="sub">Top line: Zoho People check-in · bottom line: real working time in CRM</div></div><LiveBadge /></div>
    <Filters f={d.f} set={d.setF} />
    <div className="card tbl"><table>
      <thead><tr><th className="l">Team member</th>{days.map((x) => <th key={x}>{x.slice(5)}</th>)}</tr></thead>
      <tbody>{people.map((s) => <tr key={s.id}>
        <td className="l"><Link href={`/user?id=${s.id}`}><b>{s.full_name}</b></Link><div className="sub">{s.team} · {BRANCH_NAME[s.branch]}</div></td>
        {days.map((x) => { const a = localAttendance(att[s.email + "|" + x], s.branch); const m = Number(act[s.id + "|" + x] ?? 0);
          const cls = a?.status === "Present" ? "green" : a?.status ? "grey" : "";
          return <td key={x} title={a ? `${a.status} · in ${a.first_in ?? "-"} · out ${a.last_out ?? "-"} · ${a.total_hours ?? ""} h${a.late_in ? " · late " + a.late_in : ""}${a.early_out ? " · left early " + a.early_out : ""}` : "No Zoho People record"}>
            {a ? <span className={"pill " + (a.status === "Present" ? (a.late_in && a.late_in > "00:10" ? "amber" : "green") : a.status === "Absent" ? "red" : "grey")}>{a.status === "Present" ? (a.first_in?.slice(-8, -3) || "In") : (a.status ?? "").slice(0, 7)}</span> : <span className="muted">·</span>}
            <div className={m === 0 && a?.status === "Present" ? "bad sub" : "sub"}>{m ? mins(m) : "0m"}</div></td>; })}
      </tr>)}</tbody>
    </table></div>
    <p className="sub">Green = on time · Amber = more than 10 min late · Red = absent. Hover a cell for in/out times and hours (India staff: India time · Canada staff: Surrey time). Red “0m” = checked in but no CRM work that day.</p>
  </>);
}
