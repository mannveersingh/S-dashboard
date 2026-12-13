"use client";
import { useEffect, useState } from "react";
import { LiveBadge, useLive } from "@/components/Shell";
import { supabase } from "@/lib/supabase";
import { today, type Staff } from "@/lib/data";

// Filing targets tab (13 Dec 2026). The India filing-department emails (surrey-email-assets, worker/src/filing.py)
// read table `filing_targets` on every run. One row = one TARGET PERIOD: start_date..end_date, period_target (total
// second payment to collect in the period) and daily_target (per working day). staff_id null = every filing officer;
// a personal row for the same day beats it. Collected = confirmed Second Payment (₹) on deals the officer OWNS.
type Row = { id: number; staff_id: string | null; start_date: string; end_date: string | null; period_target: number; daily_target: number; note: string | null; updated_by: string | null; updated_at: string };

// Same six officers as settings.yaml → filing.members in surrey-email-assets.
const FILING = ["1126240000001780001", "1126240000002033001", "1126240000010862065", "1126240000002033005", "1126240000002033009", "1126240000015564076"];

const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
const nice = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const num = (v: string) => (v.trim() === "" ? null : Math.max(0, Math.round(Number(v))));
// Mon–Sat working days between two dates (holidays are also removed by the email itself)
const workDays = (a: string, b: string) => { let n = 0; for (let d = new Date(a + "T12:00:00Z"); d <= new Date(b + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + 1)) if (d.getUTCDay() !== 0) n++; return n; };

export default function FilingTargets() {
  const { tick } = useLive();
  const t0 = today();
  const [staff, setStaff] = useState<Staff[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [me, setMe] = useState("");
  const [msg, setMsg] = useState<{ t: string; bad?: boolean } | null>(null);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState<number | null>(null);
  const [start, setStart] = useState(t0);
  const [end, setEnd] = useState(t0);
  const [total, setTotal] = useState("");
  const [daily, setDaily] = useState("");
  const [who, setWho] = useState("*");
  const flash = (t: string, bad = false) => { setMsg({ t, bad }); setTimeout(() => setMsg(null), 7000); };

  useEffect(() => { supabase.auth.getUser().then(({ data }) => setMe(data.user?.email ?? "")); }, []);
  useEffect(() => {
    (async () => {
      const [s, r] = await Promise.all([
        supabase.from("staff").select("*").in("id", FILING).order("full_name"),
        supabase.from("filing_targets").select("*").order("start_date", { ascending: false }),
      ]);
      if (s.error || r.error) return flash("Could not load filing targets: " + (s.error || r.error)!.message, true);
      setStaff(s.data as Staff[]); setRows(r.data as Row[]);
    })();
  }, [tick, reload]);

  const name = (id: string | null) => (id ? staff.find((s) => s.id === id)?.full_name ?? id : "All filing officers");
  const wd = start && end && end >= start ? workDays(start, end) : 0;

  const save = async () => {
    const T = num(total), D = num(daily);
    if (!start || !end || end < start) return flash("Choose a start date and an end date on or after it.", true);
    if (T === null || D === null) return flash("Fill in both the period target and the daily target.", true);
    setBusy(true);
    const ex = rows.find((r) => (r.staff_id ?? "*") === who && r.start_date === start);
    const body = { end_date: end, period_target: T, daily_target: D, updated_by: me, updated_at: new Date().toISOString() };
    const { error } = ex ? await supabase.from("filing_targets").update(body).eq("id", ex.id)
      : await supabase.from("filing_targets").insert({ ...body, staff_id: who === "*" ? null : who, start_date: start, note: "Set on the dashboard" });
    setBusy(false);
    if (error) return flash("Not saved: " + error.message, true);
    setTotal(""); setDaily(""); setReload((x) => x + 1);
    flash(`Saved: ${name(who === "*" ? null : who)} – ${inr(T)} from ${nice(start)} to ${nice(end)}, ${inr(D)} a day. The next filing email uses it.`);
  };

  const remove = async (r: Row) => {
    if (sure !== r.id) { setSure(r.id); setTimeout(() => setSure(null), 4000); return; }
    const { error } = await supabase.from("filing_targets").delete().eq("id", r.id);
    if (error) return flash("Not deleted: " + error.message, true);
    setReload((x) => x + 1); flash("Target period deleted.");
  };

  const state = (r: Row) => t0 < r.start_date ? ["Starts " + nice(r.start_date), "blue"] : r.end_date && t0 > r.end_date ? ["Ended", "grey"] : ["Running", "green"];

  return (<>
    <div className="top"><div><h1>Filing targets</h1>
      <div className="sub">Second-payment collection targets for the India filing department, set per period (for example 11–20 December). The 10 AM report and 4 PM reminder read them on every run.</div></div><LiveBadge /></div>
    {msg && <div className="card" style={{ marginBottom: 14, borderColor: msg.bad ? "var(--red)" : "var(--green)", color: msg.bad ? "var(--red)" : "var(--green)" }}>{msg.t}</div>}

    <div className="card" style={{ marginBottom: 14 }}>
      <h2>New or changed target period</h2>
      <div className="sub" style={{ marginBottom: 10 }}>Same start date + same person = the existing period is updated.</div>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "end" }}>
        <label className="sub">From<br /><input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
        <label className="sub">To (last day)<br /><input type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
        <label className="sub">Target for the period (₹)<br /><input type="number" min={0} value={total} onChange={(e) => setTotal(e.target.value)} style={{ width: 140 }} /></label>
        <label className="sub">Per working day (₹)<br /><input type="number" min={0} value={daily} onChange={(e) => setDaily(e.target.value)} style={{ width: 130 }} /></label>
        <label className="sub">For<br /><select value={who} onChange={(e) => setWho(e.target.value)}>
          <option value="*">All filing officers</option>
          {FILING.map((id) => <option key={id} value={id}>{name(id)}</option>)}</select></label>
      </div>
      <div className="sub" style={{ marginTop: 8 }}>{wd ? `${wd} working days (Mon–Sat)` : ""}{wd && num(daily) ? ` × ${inr(num(daily)!)} = ${inr(wd * num(daily)!)}` : ""}</div>
      <button className="btn" style={{ width: "auto", marginTop: 12 }} disabled={busy} onClick={save}>Save target period</button>
    </div>

    <div className="card" style={{ marginBottom: 14 }}>
      <h2>Target periods</h2>
      {rows.length === 0 && <p className="sub">No target period yet – emails use ₹66,000 a day with no period target.</p>}
      {rows.length > 0 && <div className="tbl"><table>
        <thead><tr><th className="l">Period</th><th className="l">For</th><th>Period target</th><th>Per day</th><th className="l">Status</th><th className="l">Set by</th><th></th></tr></thead>
        <tbody>{rows.map((r) => { const st = state(r); return <tr key={r.id}>
          <td className="l">{nice(r.start_date)} → {r.end_date ? nice(r.end_date) : "open"}</td>
          <td className="l">{name(r.staff_id)}</td>
          <td><b>{inr(r.period_target)}</b></td><td>{inr(r.daily_target)}</td>
          <td className="l"><span className={"pill " + st[1]}>{st[0]}</span></td>
          <td className="l sub">{(r.updated_by ?? "").split("@")[0] || "–"}</td>
          <td><button className="btn ghost" style={{ color: "var(--red)" }} onClick={() => remove(r)}>{sure === r.id ? "Click again" : "Delete"}</button></td></tr>; })}</tbody>
      </table></div>}
    </div>
    <p className="sub">Collected = Second Payment (₹) with Second Payment Confirmation “Yes”, counted on its confirmation date, on deals the officer owns.
      Hold deals are never counted. Other currencies are listed in the email but not added.</p>
  </>);
}
