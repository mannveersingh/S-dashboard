"use client";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import Filters from "@/components/Filters";
import { LiveBadge, useLive } from "@/components/Shell";
import { useDash } from "@/components/useDash";
import { supabase } from "@/lib/supabase";
import { BRANCH_NAME, daysBetween, emptyTotals, mins, pct, score, today, totalsBy } from "@/lib/data";

const ZOHO = "https://crm.zoho.in/crm/org60059564997/tab/";
const t = (s: string | null, tz: string) => s ? new Date(s).toLocaleString("en-IN", { timeZone: tz, day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "–";

export default function Page() { return <Suspense fallback={<div className="empty">Loading…</div>}><User /></Suspense>; }

function User() {
  const id = useSearchParams().get("id") ?? "";
  const d = useDash({ period: "week" });
  const { tick } = useLive();
  const s = d.staff.find((x) => x.id === id);
  const mine = d.days.filter((x) => x.staff_id === id);
  const tot = totalsBy(mine, () => "me")["me"] ?? emptyTotals();
  const o = d.open[id];
  const chart = useMemo(() => { const by = Object.fromEntries(mine.map((x) => [x.day, x]));
    return daysBetween(d.range.from, d.range.to).map((day) => ({ day: day.slice(5), Leads: by[day]?.leads_assigned ?? 0,
      Calls: by[day]?.calls_made ?? 0, Tasks: by[day]?.tasks_completed ?? 0, "Active (h)": Math.round((by[day]?.active_minutes ?? 0) / 6) / 10 })); }, [mine, d.range]);

  const [leads, setLeads] = useState<any[]>([]); const [tasks, setTasks] = useState<any[]>([]); const [calls, setCalls] = useState<any[]>([]);
  const [att, setAtt] = useState<any[]>([]); const [mails, setMails] = useState<any[]>([]); const [tl, setTl] = useState<{ ts: string; kind: string }[]>([]);
  const [tlDay, setTlDay] = useState(today());
  useEffect(() => {
    if (!id) return;
    const from = d.range.from, to = d.range.to + "T23:59:59";
    supabase.from("lead_touch").select("*").eq("owner_id", id).gte("created_time", from).lte("created_time", to).order("created_time", { ascending: false }).limit(300).then(({ data }) => setLeads(data ?? []));
    supabase.from("tasks").select("*").eq("owner_id", id).neq("status", "Completed").order("due_date").limit(100).then(({ data }) => setTasks(data ?? []));
    supabase.from("calls").select("*").eq("owner_id", id).order("created_time", { ascending: false }).limit(30).then(({ data }) => setCalls(data ?? []));
    supabase.from("email_log").select("id,sent_at,kind,subject,test_mode").eq("staff_id", id).order("sent_at", { ascending: false }).limit(30).then(({ data }) => setMails(data ?? []));
  }, [id, d.range.from, d.range.to, tick]);
  useEffect(() => { if (s?.email) supabase.from("attendance").select("*").eq("email", s.email).gte("day", d.range.from).lte("day", d.range.to).order("day", { ascending: false }).then(({ data }) => setAtt(data ?? [])); }, [s?.email, d.range.from, d.range.to, tick]);
  useEffect(() => { if (id) supabase.rpc("user_timeline", { p_staff: id, p_day: tlDay }).then(({ data }) => setTl((data ?? []) as any)); }, [id, tlDay, tick]);

  if (!s) return <div className="empty">{d.loading ? "Loading…" : "User not found"}</div>;
  const tz = s.tz || "Asia/Kolkata";
  const late = leads.filter((l) => l.first_touch && new Date(l.first_touch).getTime() - new Date(l.created_time).getTime() > 864e5);
  const never = leads.filter((l) => !l.first_touch);
  const rate = pct(tot.leads_contacted_24h, tot.leads_assigned);
  const hour = (ts: string) => { const p = new Date(ts).toLocaleTimeString("en-GB", { timeZone: tz, hour12: false }).split(":").map(Number); return p[0] + p[1] / 60; };

  return (<>
    <div className="top"><div><h1>{s.full_name}</h1>
      <div className="sub">{s.role_name} · {s.team} · {BRANCH_NAME[s.branch]} · {s.email}</div>
      <div style={{ marginTop: 6 }}>{s.warning_level > 0 ? <span className="pill red">Warning {s.warning_level}</span> : <span className="pill green">No warning</span>}
        {s.warning_note && <span className="sub" style={{ marginLeft: 8 }}>{s.warning_note}</span>}</div></div><LiveBadge /></div>
    <Filters f={d.f} set={d.setF} hideTeam />
    <div className="grid k6" style={{ marginBottom: 14 }}>
      <K l="Score" v={score(tot, o)} /><K l="Leads received" v={tot.leads_assigned} h={`${rate ?? "–"}% within 24h`} />
      <K l="Calls made" v={tot.calls_made} h={`${mins(tot.call_minutes)} talk · ${tot.calls_scheduled} scheduled`} />
      <K l="Tasks done" v={tot.tasks_completed} h={`${tot.tasks_created} created · ${tot.notes} notes`} />
      <K l="Retained" v={tot.retained} h={`${tot.deals_created} deals created`} />
      <K l="Active in CRM" v={mins(tot.active_minutes)} h={`${tot.days_active} active days`} />
    </div>
    <div className="grid c2" style={{ marginBottom: 14 }}>
      <div className="card"><h2>Day by day</h2>
        <ResponsiveContainer width="100%" height={230}><BarChart data={chart}><CartesianGrid stroke="#eee" vertical={false} />
          <XAxis dataKey="day" fontSize={11} /><YAxis fontSize={11} width={30} /><Tooltip /><Legend />
          <Bar dataKey="Leads" fill="#14171c" /><Bar dataKey="Calls" fill="#C8102E" /><Bar dataKey="Tasks" fill="#15803d" /><Bar dataKey="Active (h)" fill="#94a3b8" />
        </BarChart></ResponsiveContainer></div>
      <div className="card"><h2>Pending right now</h2>
        <table><tbody>
          <tr><td>Leads not contacted (older than 24h)</td><td className={o?.untouched_leads_24h ? "bad" : ""}>{o?.untouched_leads_24h ?? 0}</td></tr>
          <tr><td>Overdue tasks</td><td className={o?.overdue_tasks ? "bad" : ""}>{o?.overdue_tasks ?? 0}</td></tr>
          <tr><td>Overdue calls</td><td className={o?.overdue_calls ? "bad" : ""}>{o?.overdue_calls ?? 0}</td></tr>
          <tr><td>Open tasks (all)</td><td>{o?.open_tasks ?? 0}</td></tr>
        </tbody></table></div>
    </div>
    <div className="card" style={{ marginBottom: 14 }}>
      <div className="top" style={{ marginBottom: 8 }}><h2 style={{ margin: 0 }}>What they did in Zoho · timeline</h2><input type="date" value={tlDay} onChange={(e) => setTlDay(e.target.value)} /></div>
      <div className="tl">{tl.map((e, i) => { const h = hour(e.ts); return <i key={i} title={`${t(e.ts, tz)} · ${e.kind}`} style={{ left: `${Math.max(0, Math.min(100, ((h - 7) / 15) * 100))}%`, width: 3 }} />; })}</div>
      <div className="sub" style={{ display: "flex", justifyContent: "space-between" }}><span>7 AM</span><span>11 AM</span><span>3 PM</span><span>7 PM</span><span>10 PM</span></div>
      <p className="sub">{tl.length} actions · first {tl[0] ? t(tl[0].ts, tz) : "–"} · last {tl.length ? t(tl[tl.length - 1].ts, tz) : "–"} ({tz === "Asia/Kolkata" ? "IST" : "PT"})</p>
    </div>
    <div className="grid c2" style={{ marginBottom: 14 }}>
      <List title={`Leads never contacted (${never.length})`} rows={never} cols={[["Lead", (l) => <a target="_blank" href={ZOHO + "Leads/" + l.id}>{l.full_name}</a>], ["Source", (l) => l.lead_source], ["Created", (l) => t(l.created_time, tz)]]} />
      <List title={`Leads contacted late, after 24h (${late.length})`} rows={late} cols={[["Lead", (l) => <a target="_blank" href={ZOHO + "Leads/" + l.id}>{l.full_name}</a>], ["Created", (l) => t(l.created_time, tz)], ["First contact", (l) => t(l.first_touch, tz)]]} />
      <List title={`Open tasks (${tasks.length})`} rows={tasks} cols={[["Task", (x) => <a target="_blank" href={ZOHO + "Tasks/" + x.id}>{x.subject}</a>], ["Due", (x) => <span className={x.due_date && x.due_date < today() ? "bad" : ""}>{x.due_date ?? "–"}</span>], ["Status", (x) => x.status]]} />
      <List title="Latest calls" rows={calls} cols={[["Call", (x) => x.subject], ["Status", (x) => x.call_status], ["Length", (x) => mins((x.duration_sec ?? 0) / 60)], ["When", (x) => t(x.created_time, tz)]]} />
      <List title="Attendance (Zoho People)" rows={att} cols={[["Day", (x) => x.day], ["Status", (x) => <span className={"pill " + (x.status === "Present" ? "green" : "grey")}>{x.status ?? "–"}</span>], ["In", (x) => x.first_in ?? "–"], ["Out", (x) => x.last_out ?? "–"], ["Hours", (x) => x.total_hours ?? "–"]]} />
      <List title="Emails sent to them" rows={mails} cols={[["Sent", (x) => t(x.sent_at, tz)], ["Type", (x) => x.kind], ["Subject", (x) => <a href={`/emails?id=${x.id}`}>{x.subject}</a>]]} />
    </div>
  </>);
}

function K({ l, v, h }: { l: string; v: any; h?: string }) { return <div className="card kpi"><div className="l">{l}</div><div className="v">{v}</div>{h && <div className="h">{h}</div>}</div>; }
function List({ title, rows, cols }: { title: string; rows: any[]; cols: [string, (r: any) => any][] }) {
  return <div className="card"><h2>{title}</h2>{rows.length ? <div className="tbl" style={{ maxHeight: 320 }}><table>
    <thead><tr>{cols.map(([h]) => <th key={h} className="l">{h}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={r.id ?? i}>{cols.map(([h, f]) => <td key={h} className="l" style={{ whiteSpace: "normal" }}>{f(r)}</td>)}</tr>)}</tbody>
  </table></div> : <div className="empty">None</div>}</div>;
}
