"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { LiveBadge, useLive } from "@/components/Shell";
import { supabase } from "@/lib/supabase";
import { PERIODS, PeriodKey, ZOHO, addDays, downloadCsv, fetchAll, gap, mins, pct, periodRange, when } from "@/lib/data";

// Aircall is used by the Canada staff, so days and times here are BC time (UTC-7 all year, see AGENTS.md).
const TZ = "Etc/GMT+7", OFF = "-07:00";
const bcToday = () => new Date().toLocaleDateString("en-CA", { timeZone: TZ });
const t = (s: string | null | undefined) => when(s, TZ);
const START = "2026-12-01";
const REASON: Record<string, string> = { out_of_opening_hours: "Outside opening hours", short_abandoned: "Hung up within seconds", abandoned_in_ivr: "Hung up in the menu",
  abandoned: "Hung up while waiting", no_available_agent: "No staff available", agents_did_not_answer: "Staff did not answer" };
const STATUS: Record<string, string> = { do_not_disturb: "do not disturb", in_call: "on a call", after_call_work: "after-call work", on_mobile: "on mobile" };
const nice = (s: string | null | undefined) => (s ? STATUS[s] ?? s.replace(/_/g, " ") : "–");

type Call = any;
type Tab = "staff" | "missed" | "calls" | "sms" | "status";

type Kind = "recording" | "voicemail";
const audioCall = (id: number, kind: Kind, download = false) => supabase.functions.invoke("aircall-sync", { body: { action: "media", call_id: id, kind, download } });
function Player({ id, kind, name }: { id: number; kind: Kind; name: string }) {
  const [url, setUrl] = useState(""); const [st, setSt] = useState(""); const [dl, setDl] = useState("");
  const load = async () => {
    setSt("Loading…");
    const { data, error } = await audioCall(id, kind);
    if (error || !data?.url) setSt("Not available"); else { setUrl(data.url); setSt(""); }
  };
  const save = async () => {
    setDl("…");
    try {
      const { data, error } = await audioCall(id, kind, true);
      if (error) throw error;
      let file: Blob = data;
      if (!(data instanceof Blob)) { const r = await fetch(data.url); if (!r.ok) throw new Error(String(r.status)); file = await r.blob(); }
      const a = document.createElement("a"), href = URL.createObjectURL(file);
      a.href = href; a.download = `${name}${kind === "voicemail" ? " voicemail" : ""}.${file.type.includes("wav") ? "wav" : "mp3"}`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(href), 10_000); setDl("");
    } catch { setDl("Failed, try again"); }
  };
  return <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
    {url ? <audio controls autoPlay src={url} style={{ height: 32, width: 230 }} onError={() => { setUrl(""); setSt("Link expired, press again"); }} />
      : <button className="btn ghost" onClick={load} disabled={st === "Loading…"}>{st || (kind === "voicemail" ? "▶ Voicemail" : "▶ Play")}</button>}
    <button className="btn ghost" onClick={save} disabled={dl === "…"} title={`Download ${kind}`} aria-label={`Download ${kind}`}>{dl === "…" ? "Downloading…" : dl || "⬇ Download"}</button>
  </span>;
}

export default function Aircall() {
  const { tick } = useLive();
  const [tab, setTab] = useState<Tab>("staff"); const [period, setPeriod] = useState<PeriodKey>("today");
  const [custom, setCustom] = useState({ from: bcToday(), to: bcToday() });
  const [num, setNum] = useState(""); const [who, setWho] = useState(""); const [dir, setDir] = useState(""); const [q, setQ] = useState("");
  const [calls, setCalls] = useState<Call[]>([]); const [events, setEvents] = useState<any[]>([]); const [sms, setSms] = useState<any[]>([]); const [log, setLog] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]); const [nums, setNums] = useState<any[]>([]); const [run, setRun] = useState<any>(null); const [firstEvent, setFirstEvent] = useState<string | null>(null);
  const [loading, setLoading] = useState(true); const [err, setErr] = useState("");
  const r = periodRange(period, custom, bcToday());
  const from = r.from + "T00:00:00" + OFF, end = addDays(r.to, 1) + "T00:00:00" + OFF;

  useEffect(() => {
    let alive = true; setLoading(true);
    const range = (table: string, col: string, to = end) => fetchAll<any>((a, b) => supabase.from(table).select("*").gte(col, from).lt(col, to).order(col, { ascending: false }).order("id").range(a, b));
    const list = async (table: string) => { const { data, error } = await supabase.from(table).select("*").order("name"); if (error) throw error; return data ?? []; };
    Promise.all([
      range("aircall_calls", "started_at", addDays(r.to, 8) + "T00:00:00" + OFF),     // 7 extra days: call-backs made after the period
      range("aircall_call_events", "at"), range("aircall_messages", "at"), range("aircall_status_log", "at"),
      list("aircall_users"), list("aircall_numbers"),
      supabase.from("aircall_sync_runs").select("*").not("finished_at", "is", null).order("id", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("aircall_call_events").select("at").eq("event", "ringing_on_agent").order("at").limit(1).maybeSingle(),
    ]).then(([c, e, m, l, u, n, s, f]) => {
      if (!alive) return;
      setCalls(c); setEvents(e); setSms(m); setLog(l); setUsers(u); setNums(n); setRun(s.data); setFirstEvent(f.data?.at ?? null); setErr("");
    }).catch((e) => alive && setErr(e.message ?? String(e))).finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [from, end, tick]);

  const U = useMemo(() => Object.fromEntries(users.map((u) => [u.id, u])), [users]);
  const N = useMemo(() => Object.fromEntries(nums.map((n) => [n.id, n])), [nums]);
  const okNum = (x: any) => !num || String(x.number_id) === num;
  const inRange = useMemo(() => calls.filter((c) => new Date(c.started_at) < new Date(end) && okNum(c)), [calls, end, num]);

  // first contact with the same caller after a missed call: we called them, or they called again and someone answered
  const back = useMemo(() => {
    const by: Record<string, Call[]> = {};
    [...calls].reverse().forEach((c) => { if (c.phone_key) (by[c.phone_key] ??= []).push(c); });
    const out: Record<string, Call> = {};
    calls.forEach((c) => { if (isMissed(c) && c.phone_key) { const n = by[c.phone_key].find((x) => x.started_at > c.started_at && (x.direction === "outbound" || x.answered_at)); if (n) out[c.id] = n; } });
    return out;
  }, [calls]);

  const missed = inRange.filter(isMissed);
  const inbound = inRange.filter((c) => c.direction === "inbound" && c.status === "done"), outbound = inRange.filter((c) => c.direction === "outbound");
  const talk = (l: Call[]) => l.reduce((a, c) => a + (c.talk_sec ?? 0), 0) / 60;
  const noBack = missed.filter((c) => !back[c.id]);

  const byStaff = useMemo(() => {
    const byId = Object.fromEntries(calls.map((c) => [c.id, c]));
    return users.map((u) => {
      const mine = inRange.filter((c) => c.user_id === u.id);
      const out = mine.filter((c) => c.direction === "outbound"), ans = mine.filter((c) => c.direction === "inbound" && c.answered_at);
      const rang = new Set(events.filter((e) => e.event === "ringing_on_agent" && e.user_id === u.id && byId[e.call_id]?.direction === "inbound" && okNum(byId[e.call_id])).map((e) => e.call_id));
      const notAns = [...rang].filter((id) => !(byId[id].user_id === u.id && byId[id].answered_at)).length;
      const times = mine.map((c) => c.started_at).sort();
      return { u, out: out.length, conn: out.filter((c) => c.answered_at).length, ans: ans.length, rang: rang.size, notAns, talk: talk(mine), first: times[0], last: times[times.length - 1],
        sms: sms.filter((m) => m.direction === "outbound" && m.user_id === u.id && okNum(m)).length };
    }).sort((a, b) => b.out + b.ans - a.out - a.ans);
  }, [users, inRange, events, sms, calls, num]);

  const list = inRange.filter((c) => (!who || String(c.user_id) === who) && (!dir || (dir === "missed" ? isMissed(c) : dir === "nc" ? c.direction === "outbound" && !c.answered_at : c.direction === dir))
    && (!q || `${c.phone ?? ""} ${c.phone_key ?? ""} ${c.zoho_name ?? ""} ${c.contact_name ?? ""}`.toLowerCase().includes(q.toLowerCase())));
  const client = (c: Call) => c.lead_id ? <a target="_blank" href={ZOHO + "Leads/" + c.lead_id}>{c.zoho_name ?? "Lead"}</a> : c.contact_id ? <a target="_blank" href={ZOHO + "Contacts/" + c.contact_id}>{c.zoho_name ?? "Client"}</a>
    : c.contact_name || <span className="muted">not in Zoho</span>;
  const person = (id: any) => !U[id] ? <span className="muted">–</span> : U[id].staff_id ? <Link href={`/user?id=${U[id].staff_id}`}>{U[id].name}</Link> : U[id].name;
  const result = (c: Call) => isMissed(c) ? <span className="pill red">Missed</span> : c.status !== "done" ? <span className="pill amber">In progress</span>
    : c.answered_at ? <span className="pill green">{c.direction === "inbound" ? "Answered" : "Connected"}</span> : <span className="pill grey">Not connected</span>;
  // e.g. "2026-12-23 14.08 Jaismeen Brar - Gurkiran K"
  const fileName = (c: Call) => `${new Date(c.started_at).toLocaleString("sv-SE", { timeZone: TZ }).slice(0, 16).replace(":", ".")} ${U[c.user_id]?.name ?? "Missed"} - ${c.zoho_name || c.contact_name || c.phone || c.id}`.replace(/[\\/:*?"<>|]+/g, " ").trim();
  const audio = (c: Call) => <>{c.has_recording && <Player id={c.id} kind="recording" name={fileName(c)} />}{c.has_voicemail && <Player id={c.id} kind="voicemail" name={fileName(c)} />}{!c.has_recording && !c.has_voicemail && <span className="muted">–</span>}</>;
  const notes = (c: Call) => [...(c.tags ?? []).map((x: string) => "#" + x), ...(c.comments ?? []).map((x: any) => x.text)].join(" · ");
  const callback = (c: Call) => back[c.id] ? `${gap(c.started_at, back[c.id].started_at)} later` : "";

  const exportCsv = () => downloadCsv(`aircall-${tab === "missed" ? "missed" : "calls"}-${r.from}-${r.to}`, (tab === "missed" ? missed : list).map((c) => ({ "When (BC)": t(c.started_at), Direction: c.direction,
    Result: isMissed(c) ? "Missed" : c.answered_at ? "Answered" : "Not connected", Reason: REASON[c.missed_reason] ?? c.missed_reason, "Team member": U[c.user_id]?.name, Number: N[c.number_id]?.name, Phone: c.phone,
    Client: c.zoho_name ?? c.contact_name, "Talk seconds": c.talk_sec, "Called back": callback(c), Notes: notes(c) })));

  const stale = run && Date.now() - new Date(run.finished_at).getTime() > 30 * 60_000;
  return (<>
    <div className="top"><div><h1>Aircall</h1><div className="sub">Calls on the Canada and UK numbers, from 1 Dec 2026. Times are BC time. Last copy: {run ? t(run.finished_at) : "not yet"}
      {run && (stale || !run.ok) && <span className="bad"> · {stale ? "copy is late" : "last copy had an error"}, see Sync status</span>}</div></div><LiveBadge /></div>
    <div className="filters">
      <div className="seg">{PERIODS.map((p) => <button key={p.key} className={period === p.key ? "on" : ""} onClick={() => setPeriod(p.key)}>{p.label}</button>)}</div>
      {period === "custom" && <><input aria-label="From" type="date" min={START} value={custom.from} onChange={(e) => e.target.value && setCustom({ ...custom, from: e.target.value })} />
        <input aria-label="To" type="date" min={START} value={custom.to} onChange={(e) => e.target.value && setCustom({ ...custom, to: e.target.value })} /></>}
      <select aria-label="Number" value={num} onChange={(e) => setNum(e.target.value)}><option value="">Both numbers</option>{nums.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</select>
    </div>
    {err && <div className="card bad" style={{ marginBottom: 14 }}>Could not load: {err}</div>}
    <div style={{ opacity: loading ? 0.5 : 1 }}>
      <div className="grid k6" style={{ marginBottom: 14 }}>{([
        ["Total calls", inRange.length, `${inbound.length} in · ${outbound.length} out`, false],
        ["Outbound connected", outbound.filter((c) => c.answered_at).length, `${pct(outbound.filter((c) => c.answered_at).length, outbound.length) ?? 0}% of ${outbound.length}`, false],
        ["Inbound answered", inbound.length - missed.length, `of ${inbound.length}`, false],
        ["Missed", missed.length, `${pct(missed.length, inbound.length) ?? 0}% of inbound`, missed.length > 0],
        ["Missed, no call back", noBack.length, "nobody spoke to or called them since", noBack.length > 0],
        ["Talk time", mins(talk(inRange)), `${inRange.filter((c) => c.has_recording).length} recordings`, false],
      ] as [string, any, string, boolean][]).map(([l, v, h, bad]) => <div key={l} className="card kpi"><div className="l">{l}</div><div className={"v " + (bad ? "bad" : "")}>{v}</div><div className="h">{h}</div></div>)}</div>
      <div className="tabs">{([["staff", "Staff"], ["missed", `Missed (${missed.length})`], ["calls", "All calls & recordings"], ["sms", `Messages (${sms.filter(okNum).length})`], ["status", "Availability log"]] as [Tab, string][])
        .map(([k, l]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>)}</div>

      {tab === "staff" && <><div className="card tbl"><table>
        <thead><tr>{["Team member", "Now", "Calls made", "Connected", "Not connected", "Inbound answered", "Rang", "Rang, not answered", "Talk time", "SMS sent", "First call", "Last call"].map((h, i) => <th key={h} className={i < 2 ? "l" : ""}>{h}</th>)}</tr></thead>
        <tbody>{byStaff.map((s) => <tr key={s.u.id}><td className="l">{person(s.u.id)}</td>
          <td className="l"><span className={"pill " + (["available", "in_call", "ringing"].includes(s.u.availability) ? "green" : s.u.availability === "offline" ? "grey" : "amber")}>{nice(s.u.availability)}</span></td>
          <td>{s.out}</td><td>{s.conn}</td><td>{s.out - s.conn}</td><td>{s.ans}</td><td>{s.rang || "–"}</td><td className={s.notAns ? "bad" : ""}>{s.rang ? s.notAns : "–"}</td>
          <td>{mins(s.talk)}</td><td>{s.sms}</td><td>{s.first ? t(s.first) : "–"}</td><td>{s.last ? t(s.last) : "–"}</td></tr>)}</tbody></table>{!byStaff.length && !loading && <div className="empty">No Aircall users copied yet.</div>}</div>
        <p className="sub">“Rang, not answered” = the person’s phone rang and they did not pick up. Calls ring staff one after another, so one missed call can count for several people; do not add this column up.
          {firstEvent ? ` Recorded since ${t(firstEvent)}.` : " Not recorded yet: it starts when live events are switched on."}</p></>}

      {tab === "missed" && <><div className="filters"><button className="btn ghost" onClick={exportCsv}>⬇ Export CSV</button></div><div className="card tbl"><table>
        <thead><tr>{["When", "Client", "Phone", "Number", "Why", "Phones that rang", "Called back", "By", "Voicemail"].map((h) => <th key={h} className="l">{h}</th>)}</tr></thead>
        <tbody>{missed.slice(0, 500).map((c) => { const rang = [...new Set(events.filter((e) => e.call_id === c.id && e.event === "ringing_on_agent").map((e) => U[e.user_id]?.name).filter(Boolean))];
          return <tr key={c.id}><td className="l">{t(c.started_at)}</td><td className="l">{client(c)}</td><td className="l">{c.phone ?? "–"}</td><td className="l">{N[c.number_id]?.name ?? "–"}</td>
            <td className="l">{REASON[c.missed_reason] ?? c.missed_reason ?? "–"}</td><td className="l" style={{ whiteSpace: "normal" }}>{rang.join(", ") || <span className="muted">–</span>}</td>
            <td className="l">{back[c.id] ? <span className="pill green">{callback(c)}</span> : <span className="pill red">No</span>}</td><td className="l">{back[c.id] ? person(back[c.id].user_id) : "–"}</td>
            <td className="l">{c.has_voicemail ? <Player id={c.id} kind="voicemail" name={fileName(c)} /> : <span className="muted">–</span>}</td></tr>; })}</tbody></table>{!missed.length && !loading && <div className="empty">No missed calls in this period.</div>}</div>
        <p className="sub">Called back = we phoned the same number again, or they rang again and someone answered, within 7 days after the period.{missed.length > 500 && ` Showing 500 of ${missed.length}; the CSV has all.`}</p></>}

      {tab === "calls" && <><div className="filters">
          <select aria-label="Team member" value={who} onChange={(e) => setWho(e.target.value)}><option value="">All team members</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
          <select aria-label="Call type" value={dir} onChange={(e) => setDir(e.target.value)}><option value="">All calls</option><option value="outbound">Outbound</option><option value="nc">Outbound, not connected</option><option value="inbound">Inbound</option><option value="missed">Missed</option></select>
          <input aria-label="Search" placeholder="Phone or client name" value={q} onChange={(e) => setQ(e.target.value)} /><button className="btn ghost" onClick={exportCsv}>⬇ Export CSV</button></div>
        <div className="card tbl"><table><thead><tr>{["When", "Team member", "Type", "Result", "Client", "Phone", "Number", "Talk", "Recording", "Tags & notes"].map((h) => <th key={h} className="l">{h}</th>)}</tr></thead>
        <tbody>{list.slice(0, 500).map((c) => <tr key={c.id}><td className="l">{t(c.started_at)}</td><td className="l">{person(c.user_id)}{c.transferred_to && c.transferred_to !== U[c.user_id]?.name && <span className="muted"> → {c.transferred_to}</span>}</td>
          <td className="l">{c.direction === "inbound" ? "↙ Inbound" : "↗ Outbound"}</td><td className="l">{result(c)}</td><td className="l" style={{ whiteSpace: "normal", minWidth: 150, maxWidth: 190 }}>{client(c)}</td><td className="l">{c.phone ?? "–"}</td><td className="l">{N[c.number_id]?.name ?? "–"}</td>
          <td className="l">{c.talk_sec ? `${Math.floor(c.talk_sec / 60)}:${String(c.talk_sec % 60).padStart(2, "0")}` : "–"}</td><td className="l">{audio(c)}</td><td className="l" style={{ whiteSpace: "normal", minWidth: 160 }}>{notes(c) || <span className="muted">–</span>}</td></tr>)}</tbody></table>
        {!list.length && !loading && <div className="empty">No calls match.</div>}</div>{list.length > 500 && <p className="sub">Showing the latest 500 of {list.length.toLocaleString()}; the CSV has all.</p>}</>}

      {tab === "sms" && <div className="card tbl"><table><thead><tr>{["When", "Direction", "Phone", "Number", "Team member", "Message", "Status"].map((h) => <th key={h} className="l">{h}</th>)}</tr></thead>
        <tbody>{sms.filter(okNum).slice(0, 500).map((m) => <tr key={m.id}><td className="l">{t(m.at)}</td><td className="l">{m.direction === "inbound" ? "↙ Received" : "↗ Sent"}</td><td className="l">{m.phone ?? "–"}</td><td className="l">{N[m.number_id]?.name ?? "–"}</td>
          <td className="l">{person(m.user_id)}</td><td className="l" style={{ whiteSpace: "normal", minWidth: 260 }}>{m.body ?? "–"}</td><td className="l">{nice(m.status)}</td></tr>)}</tbody></table>
        {!sms.length && !loading && <div className="empty">No messages in this period. Messages are copied from the day live events were switched on; Aircall does not give older ones.</div>}</div>}

      {tab === "status" && <div className="card tbl"><table><thead><tr>{["When", "Team member", "Changed to"].map((h) => <th key={h} className="l">{h}</th>)}</tr></thead>
        <tbody>{log.slice(0, 500).map((x) => <tr key={x.id}><td className="l">{t(x.at)}</td><td className="l">{person(x.user_id)}</td><td className="l">{nice(x.status)}</td></tr>)}</tbody></table>
        {!log.length && !loading && <div className="empty">No changes recorded in this period. This log starts at go-live.</div>}</div>}
    </div>
  </>);
}
function isMissed(c: Call) { return c.direction === "inbound" && !c.answered_at && c.status === "done"; }
