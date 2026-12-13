"use client";
import { useEffect, useState } from "react";
import { LiveBadge, useLive } from "@/components/Shell";
import { supabase } from "@/lib/supabase";
import { today, type Staff } from "@/lib/data";

// Filing targets tab (added 13 Dec 2026). The India filing-department emails (surrey-email-assets, worker/src/filing.py)
// read table `filing_targets` on every run: a personal row beats the team default (staff_id null); the newest start_date
// on or before the report day wins. Collected = confirmed Second Payment (₹) on deals the officer OWNS.
type Row = { id: number; staff_id: string | null; start_date: string; monthly_target: number; daily_target: number; note: string | null; updated_by: string | null; updated_at: string };

// Same six officers as settings.yaml → filing.members in surrey-email-assets.
const FILING = ["1126240000001780001", "1126240000002033001", "1126240000010862065", "1126240000002033005", "1126240000002033009", "1126240000015564076"];

const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
const monthStart = (d: string) => d.slice(0, 7) + "-01";
const monthName = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const num = (v: string) => (v.trim() === "" ? null : Math.max(0, Math.round(Number(v))));

export default function FilingTargets() {
  const { tick } = useLive();
  const t0 = today();
  const m0 = monthStart(t0);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [me, setMe] = useState("");
  const [msg, setMsg] = useState<{ t: string; bad?: boolean } | null>(null);
  const [reload, setReload] = useState(0);
  const [v, setV] = useState<Record<string, { m: string; d: string }>>({});
  const [busy, setBusy] = useState(false);
  const flash = (t: string, bad = false) => { setMsg({ t, bad }); setTimeout(() => setMsg(null), 6000); };

  useEffect(() => { supabase.auth.getUser().then(({ data }) => setMe(data.user?.email ?? "")); }, []);
  useEffect(() => {
    (async () => {
      const [s, r] = await Promise.all([
        supabase.from("staff").select("*").in("id", FILING).order("full_name"),
        supabase.from("filing_targets").select("*").order("start_date"),
      ]);
      if (s.error || r.error) return flash("Could not load filing targets: " + (s.error || r.error)!.message, true);
      setStaff(s.data as Staff[]); setRows(r.data as Row[]);
    })();
  }, [tick, reload]);

  // Target in force today for a key ("*" = team default)
  const inForce = (k: string) => rows.filter((r) => (r.staff_id ?? "*") === k && r.start_date <= t0).sort((a, b) => b.start_date.localeCompare(a.start_date))[0];
  useEffect(() => {
    const keys = ["*", ...FILING];
    setV(Object.fromEntries(keys.map((k) => { const r = inForce(k);
      return [k, { m: r ? String(r.monthly_target) : "", d: r ? String(r.daily_target) : "" }]; })));
  }, [rows]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    setBusy(true);
    let n = 0;
    for (const k of ["*", ...FILING]) {
      const m = num(v[k]?.m ?? ""), d = num(v[k]?.d ?? "");
      const cur = inForce(k);
      if (k === "*" && (m === null || d === null)) { setBusy(false); return flash("The team default needs both a monthly and a daily target.", true); }
      if (m === null && d === null) continue;                      // personal box empty = use the team default
      if (m === null || d === null) { setBusy(false); return flash("Fill both monthly and daily for " + (staff.find((s) => s.id === k)?.full_name ?? k) + ", or leave both empty.", true); }
      if (cur && cur.monthly_target === m && cur.daily_target === d) continue;
      const exact = rows.find((r) => (r.staff_id ?? "*") === k && r.start_date === m0);
      const body = { monthly_target: m, daily_target: d, updated_by: me, updated_at: new Date().toISOString() };
      const { error } = exact ? await supabase.from("filing_targets").update(body).eq("id", exact.id)
        : await supabase.from("filing_targets").insert({ ...body, staff_id: k === "*" ? null : k, start_date: m0, note: "Set on the dashboard" });
      if (error) { setBusy(false); return flash("Not saved: " + error.message, true); }
      n++;
    }
    setBusy(false); setReload((x) => x + 1);
    flash(n ? `Filing targets saved (${n} changed) – from ${monthName(m0)} until you change them. The next filing email uses them.` : "Nothing changed.");
  };

  const def = inForce("*");
  return (<>
    <div className="top"><div><h1>Filing targets</h1>
      <div className="sub">Second-payment collection targets for the India filing department. The 10 AM report and 4 PM reminder read these on every run.</div></div><LiveBadge /></div>
    {msg && <div className="card" style={{ marginBottom: 14, borderColor: msg.bad ? "var(--red)" : "var(--green)", color: msg.bad ? "var(--red)" : "var(--green)" }}>{msg.t}</div>}

    <div className="card" style={{ marginBottom: 14 }}>
      <h2>Team default – every filing officer</h2>
      <div className="sub" style={{ marginBottom: 10 }}>Used for every officer without a personal target. Now in force: {def ? `${inr(def.monthly_target)} a month · ${inr(def.daily_target)} a day (from ${monthName(def.start_date)})` : "none – emails use ₹5,28,000 / ₹66,000"}.</div>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "end" }}>
        <label className="sub">Monthly target (₹)<br /><input type="number" min={0} value={v["*"]?.m ?? ""} onChange={(e) => setV({ ...v, "*": { ...v["*"], m: e.target.value } })} style={{ width: 140 }} /></label>
        <label className="sub">Daily target (₹)<br /><input type="number" min={0} value={v["*"]?.d ?? ""} onChange={(e) => setV({ ...v, "*": { ...v["*"], d: e.target.value } })} style={{ width: 140 }} /></label>
      </div>
    </div>

    <div className="card" style={{ marginBottom: 14 }}>
      <h2>Personal targets (optional)</h2>
      <div className="sub" style={{ margin: "6px 0 12px" }}>Leave both boxes empty to use the team default.</div>
      <div className="tbl"><table>
        <thead><tr><th className="l">Filing officer</th><th>Monthly (₹)</th><th>Daily (₹)</th><th className="l">In force</th></tr></thead>
        <tbody>{FILING.map((id) => { const s = staff.find((x) => x.id === id); const cur = inForce(id); const use = cur ?? def;
          return <tr key={id}>
            <td className="l">{s?.full_name ?? id}</td>
            <td><input type="number" min={0} placeholder={def ? String(def.monthly_target) : ""} value={v[id]?.m ?? ""} onChange={(e) => setV({ ...v, [id]: { ...v[id], m: e.target.value } })} style={{ width: 120 }} /></td>
            <td><input type="number" min={0} placeholder={def ? String(def.daily_target) : ""} value={v[id]?.d ?? ""} onChange={(e) => setV({ ...v, [id]: { ...v[id], d: e.target.value } })} style={{ width: 110 }} /></td>
            <td className="l sub">{use ? `${inr(use.monthly_target)} / ${inr(use.daily_target)} · ${cur ? "personal" : "team default"}${use.updated_by ? " · " + use.updated_by.split("@")[0] : ""}` : "–"}</td></tr>; })}</tbody>
      </table></div>
      <button className="btn" style={{ width: "auto", marginTop: 12 }} disabled={busy} onClick={save}>Save filing targets for {monthName(m0)}</button>
    </div>
    <p className="sub">Collected = Second Payment (₹) with Second Payment Confirmation “Yes”, counted on its confirmation date, on deals the officer owns (same rule as the emails).
      Other currencies are listed in the email but not added. Who changed what is saved with each target.</p>
  </>);
}
