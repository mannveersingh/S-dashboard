"use client";
import { localAttendance } from "@/lib/attendance";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import Filters from "@/components/Filters";
import LeadTable, { LeadFilter } from "@/components/LeadTable";
import { Donut, CONTACT_COLORS } from "@/components/Charts";
import { LiveBadge, useLive } from "@/components/Shell";
import { useDash } from "@/components/useDash";
import { supabase } from "@/lib/supabase";
import Num from "@/components/Num";
import { BRANCH_NAME, Mix, ZOHO, daysBetween, emptyTotals, loadMix, mins, pct, score, today, totalsBy, when } from "@/lib/data";

export default function Page() { return <Suspense fallback={<div className="empty">Loading…</div>}><User /></Suspense>; }

type Tab = "assigned" | "created" | "never" | "late" | "all";
function User() {
  const id = useSearchParams().get("id") ?? "";
  const d = useDash({ period: "month" });
  const { tick } = useLive();
  const s = d.staff.find((x) => x.id === id);
  const names = useMemo(() => Object.fromEntries(d.staff.map((x) => [x.id, x.full_name])), [d.staff]);
  const mine = d.days.filter((x) => x.staff_id === id);
  const tot = totalsBy(mine, () => "me")["me"] ?? emptyTotals();
  const o = d.open[id]; const a = d.allTime[id];
  const chart = useMemo(() => { const by = Object.fromEntries(mine.map((x) => [x.day, x]));
    return daysBetween(d.range.from, d.range.to).map((day) => ({ day: day.slice(8) + "/" + day.slice(5, 7), Assigned: by[day]?.leads_assigned ?? 0,
      Created: by[day]?.leads_created ?? 0, Calls: by[day]?.calls_made ?? 0, Tasks: by[day]?.tasks_completed ?? 0, Notes: by[day]?.notes ?? 0 })); }, [mine, d.range]);
  const rank = useMemo(() => {
    const peers = d.staff.filter((x) => x.team === s?.team);
    const per = totalsBy(d.days, (x) => x.staff_id);
    const sorted = peers.map((p) => ({ id: p.id, sc: score(per[p.id] ?? emptyTotals(), d.open[p.id]) })).sort((x, y) => y.sc - x.sc);
    return { pos: sorted.findIndex((x) => x.id === id) + 1, of: sorted.length };
  }, [d.staff, d.days, d.open, s?.team, id]);

  const [tab, setTab] = useState<Tab>("assigned");
  const [mix, setMix] = useState<Mix[]>([]);
  const [tasks, setTasks] = useState<any[]>([]); const [calls, setCalls] = useState<any[]>([]); const [leadName, setLeadName] = useState<Record<string, string>>({});
  const [att, setAtt] = useState<any[]>([]); const [mails, setMails] = useState<any[]>([]); const [tl, setTl] = useState<{ ts: string; kind: string }[]>([]);
  const [tlDay, setTlDay] = useState(today());
  useEffect(() => {
    if (!id) return;
    loadMix(d.range.from, d.range.to, id).then(setMix).catch(() => {});
    supabase.from("tasks").select("*").eq("owner_id", id).neq("status", "Completed").order("due_date").limit(200).then(({ data }) => setTasks(data ?? []));
    supabase.from("calls").select("*").eq("owner_id", id).gte("created_time", d.range.from + "T00:00:00+05:30").order("created_time", { ascending: false }).limit(200)
      .then(async ({ data }) => { setCalls(data ?? []);
        const ids = [...new Set([...(data ?? []).map((c: any) => c.what_id)].filter(Boolean))].slice(0, 200);
        if (ids.length) { const { data: ls } = await supabase.from("leads").select("id,full_name,phone,mobile").in("id", ids);
          setLeadName(Object.fromEntries((ls ?? []).map((l: any) => [l.id, `${l.full_name ?? ""}${l.mobile || l.phone ? " · " + (l.mobile || l.phone) : ""}`]))); } });
    supabase.from("email_log").select("id,sent_at,kind,subject,test_mode").eq("staff_id", id).order("sent_at", { ascending: false }).limit(30).then(({ data }) => setMails(data ?? []));
  }, [id, d.range.from, d.range.to, tick]);
  useEffect(() => { if (s?.email) supabase.from("attendance").select("*").eq("email", s.email).gte("day", d.range.from).lte("day", d.range.to).order("day", { ascending: false }).then(({ data }) => setAtt(data ?? [])); }, [s?.email, d.range.from, d.range.to, tick]);
  useEffect(() => { if (id) supabase.rpc("user_timeline", { p_staff: id, p_day: tlDay }).then(({ data }) => setTl((data ?? []) as any)); }, [id, tlDay, tick]);

  if (!s) return <div className="empty">{d.loading ? "Loading…" : "User not found"}</div>;
  const tz = s.tz || "Asia/Kolkata";
  const rate = pct(tot.leads_contacted_24h, tot.leads_assigned);
  const hour = (ts: string) => { const p = new Date(ts).toLocaleTimeString("en-GB", { timeZone: tz, hour12: false }).split(":").map(Number); return p[0] + p[1] / 60; };
  const per = { from: d.range.from, to: d.range.to };
  const lf: Record<Tab, LeadFilter> = {
    assigned: { owner: id, ...per }, created: { creator: id, ...per }, never: { owner: id, contact: "never" },
    late: { owner: id, contact: "late", ...per }, all: { either: id },
  };
  const TABS: [Tab, string, number | undefined][] = [
    ["assigned", "Assigned in period", tot.leads_assigned], ["created", "Created in period", tot.leads_created],
    ["never", "Never contacted (all time)", a?.owned_never_contacted], ["late", "Contacted late (period)", undefined],
    ["all", "All their leads", (a?.leads_owned ?? 0) + (a?.leads_created ?? 0)],
  ];
  const overdueTasks = tasks.filter((t) => t.due_date && t.due_date < today());

  return (<>
    <div className="top">
      <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
        <div className="avatar">{s.full_name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</div>
        <div><h1>{s.full_name}</h1>
          <div className="sub">{s.role_name} · {s.team} · {BRANCH_NAME[s.branch]} · {s.email}</div>
          <div style={{ marginTop: 6, display: "flex", gap: 6, flexWrap: "wrap" }}>
            {s.warning_level > 0 ? <span className="pill red">Warning {s.warning_level}</span> : <span className="pill green">No warning</span>}
            {rank.pos > 0 && <span className="pill grey">Rank #{rank.pos} of {rank.of} {s.team}s</span>}
            {a?.last_activity && <span className="pill grey">Last CRM action {when(a.last_activity, tz)}</span>}
            {s.warning_note && <span className="sub">{s.warning_note}</span>}</div></div></div>
      <LiveBadge /></div>
    <div className="card hero" style={{ marginBottom: 14 }}>
      <div className="stat-row">
        <div><span className="l">Leads assigned (all time)</span><b><Num v={a?.leads_owned ?? 0} /></b></div>
        <div><span className="l">Leads created (all time)</span><b><Num v={a?.leads_created ?? 0} /></b></div>
        <div><span className="l">Never contacted</span><b style={{ color: "var(--red)" }}><Num v={a?.owned_never_contacted ?? 0} /></b></div>
        <div><span className="l">Calls (all time)</span><b><Num v={a?.calls_total ?? 0} /></b></div>
        <div><span className="l">Notes (all time)</span><b><Num v={a?.notes_total ?? 0} /></b></div>
        <div><span className="l">Retained (all time)</span><b><Num v={a?.retained_total ?? 0} /></b></div>
        <div><span className="l">Open / overdue tasks</span><b>{a?.open_tasks ?? 0} / <span style={{ color: "var(--red)" }}>{a?.overdue_tasks ?? 0}</span></b></div>
      </div>
    </div>
    <Filters f={d.f} set={d.setF} hideTeam />
    <div className="grid k6" style={{ marginBottom: 14 }}>
      <K l="Score" v={score(tot, o)} h={`Rank #${rank.pos} of ${rank.of}`} />
      <K l="Leads assigned / created" v={`${tot.leads_assigned} / ${tot.leads_created}`} h={`${rate ?? "–"}% contacted within 24h`} />
      <K l="Calls logged" v={tot.calls_made} h={`${tot.calls_connected} connected · ${mins(tot.call_minutes)} talk · ${tot.calls_scheduled} scheduled · ${tot.calls_missed} missed`} />
      <K l="Tasks done" v={tot.tasks_completed} h={`${tot.tasks_created} created · ${tot.notes} notes`} />
      <K l="Retained" v={tot.retained} h={`${tot.deals_created} deals created · ${tot.deal_updates} deal updates`} />
      <K l="Active in CRM" v={mins(tot.active_minutes)} h={`${tot.days_active} active days`} />
    </div>
    <div className="grid c2" style={{ marginBottom: 14 }}>
      <div className="card"><h2>Day by day</h2>
        <ResponsiveContainer width="100%" height={240}><BarChart data={chart}><CartesianGrid stroke="#eee" vertical={false} />
          <XAxis dataKey="day" fontSize={11} /><YAxis fontSize={11} width={30} /><Tooltip /><Legend />
          <Bar dataKey="Assigned" fill="#2563eb" /><Bar dataKey="Created" fill="#7c3aed" /><Bar dataKey="Calls" fill="#c8102e" /><Bar dataKey="Tasks" fill="#059669" /><Bar dataKey="Notes" fill="#64748b" />
        </BarChart></ResponsiveContainer></div>
      <div className="card"><h2>Their leads in this period</h2>
        <Donut data={mix.filter((m) => m.dim === "contact")} colors={CONTACT_COLORS} height={170} />
        <div style={{ marginTop: 14 }}><Donut data={mix.filter((m) => m.dim === "source")} height={170} /></div></div>
    </div>
    <div className="card" style={{ marginBottom: 14 }}>
      <div className="tabs">{TABS.map(([k, l, c]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}{c !== undefined && <span className="sub"> ({c.toLocaleString()})</span>}</button>)}</div>
      <LeadTable f={lf[tab]} names={names} title={TABS.find((t) => t[0] === tab)![1]} exportName={`${s.full_name}-${tab}`} />
    </div>
    <div className="card" style={{ marginBottom: 14 }}>
      <div className="top" style={{ marginBottom: 8 }}><h2 style={{ margin: 0 }}>What they did in Zoho · timeline</h2><input type="date" value={tlDay} onChange={(e) => setTlDay(e.target.value)} /></div>
      <div className="tl">{tl.map((e, i) => { const h = hour(e.ts); return <i key={i} title={`${when(e.ts, tz)} · ${e.kind}`} style={{ left: `${Math.max(0, Math.min(100, ((h - 7) / 15) * 100))}%`, width: 3 }} />; })}</div>
      <div className="sub" style={{ display: "flex", justifyContent: "space-between" }}><span>7 AM</span><span>11 AM</span><span>3 PM</span><span>7 PM</span><span>10 PM</span></div>
      <p className="sub">{tl.length} actions · first {tl[0] ? when(tl[0].ts, tz) : "–"} · last {tl.length ? when(tl[tl.length - 1].ts, tz) : "–"} ({tz === "Asia/Kolkata" ? "IST" : "PT"}) ·{" "}
        {Object.entries(tl.reduce((m: Record<string, number>, e) => ((m[e.kind] = (m[e.kind] ?? 0) + 1), m), {})).map(([k, v]) => `${v} ${k}`).join(" · ")}</p>
    </div>
    <div className="grid c2" style={{ marginBottom: 14 }}>
      <List title={`Open tasks (${tasks.length}) · ${overdueTasks.length} overdue`} rows={tasks} cols={[["Task", (x) => <a target="_blank" href={ZOHO + "Tasks/" + x.id}>{x.subject}</a>], ["Due", (x) => <span className={x.due_date && x.due_date < today() ? "bad" : ""}>{x.due_date ?? "–"}</span>], ["Status", (x) => x.status], ["Priority", (x) => x.priority ?? "–"]]} />
      <List title={`Calls in period (${calls.length})`} rows={calls} cols={[["Lead", (x) => x.what_id ? <a target="_blank" href={ZOHO + "Leads/" + x.what_id}>{leadName[x.what_id] ?? "lead"}</a> : "–"], ["Type", (x) => x.call_type ?? "–"], ["Status", (x) => <span className={"pill " + (x.call_status === "Overdue" ? "red" : x.call_status === "Completed" ? "green" : "grey")}>{x.call_status ?? "–"}</span>], ["Length", (x) => mins((x.duration_sec ?? 0) / 60)], ["When", (x) => when(x.created_time, tz)]]} />
      <List title="Attendance (Zoho People)" rows={att.map((x) => localAttendance(x, s?.branch))} cols={[["Day", (x) => x.day], ["Status", (x) => <span className={"pill " + (x.status === "Present" ? "green" : "grey")}>{x.status ?? "–"}</span>], ["In", (x) => x.first_in ?? "–"], ["Out", (x) => x.last_out ?? "–"], ["Hours", (x) => x.total_hours ?? "–"]]} />
      <List title="Emails sent to them" rows={mails} cols={[["Sent", (x) => when(x.sent_at, tz)], ["Type", (x) => x.kind], ["Subject", (x) => <a href={`/emails?id=${x.id}`}>{x.subject}</a>]]} />
    </div>
  </>);
}

function K({ l, v, h }: { l: string; v: any; h?: string }) { return <div className="card kpi"><div className="l">{l}</div><div className="v">{typeof v === "number" ? <Num v={v} /> : v}</div>{h && <div className="h">{h}</div>}</div>; }
function List({ title, rows, cols }: { title: string; rows: any[]; cols: [string, (r: any) => any][] }) {
  return <div className="card"><h2>{title}</h2>{rows.length ? <div className="tbl" style={{ maxHeight: 360 }}><table>
    <thead><tr>{cols.map(([h]) => <th key={h} className="l">{h}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={r.id ?? i}>{cols.map(([h, f]) => <td key={h} className="l" style={{ whiteSpace: "normal" }}>{f(r)}</td>)}</tr>)}</tbody>
  </table></div> : <div className="empty">None</div>}</div>;
}
