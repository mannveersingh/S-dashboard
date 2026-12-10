"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { LiveBadge, useLive } from "@/components/Shell";
import { supabase } from "@/lib/supabase";
import { addDays, BRANCH_NAME, fetchAll, today, type Branch, type Staff } from "@/lib/data";

// Targets tab. Everything here is read by the email worker (surrey-email-assets, worker/src/targets.py) on every run,
// so the next staff / branch / boss email shows it. Table `targets` (kind monthly | deadline) + branches.monthly_target.
type Row = { id: number; kind: "monthly" | "deadline"; staff_id: string; start_date: string; end_date: string | null; target: number; note: string | null; updated_by: string | null; updated_at: string };
type Deal = { counselor_owner_id: string; date_confirmation: string };

const monthStart = (d: string, add = 0) => { const x = new Date(d.slice(0, 7) + "-01T12:00:00Z"); x.setUTCMonth(x.getUTCMonth() + add); return x.toISOString().slice(0, 10); };
const nice = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const monthName = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const isOtc = (s: Staff) => /otc/i.test(s.role_name ?? "");
const num = (v: string) => (v.trim() === "" ? null : Math.max(0, Math.round(Number(v))));

function Bar({ done, target }: { done: number; target: number }) {
  const p = target ? Math.min(100, Math.round((done / target) * 100)) : 0;
  const col = p >= 100 ? "var(--green)" : p >= 60 ? "var(--amber)" : "var(--red)";
  return <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 140 }}>
    <div style={{ flex: 1, height: 8, background: "var(--bg-2)", borderRadius: 99, overflow: "hidden" }}><div style={{ width: p + "%", height: "100%", background: col }} /></div>
    <span className="sub" style={{ width: 34, textAlign: "right" }}>{target ? p + "%" : "–"}</span></div>;
}

export default function Targets() {
  const { tick } = useLive();
  const t0 = today();
  const [staff, setStaff] = useState<Staff[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [me, setMe] = useState("");
  const [msg, setMsg] = useState<{ t: string; bad?: boolean } | null>(null);
  const [reload, setReload] = useState(0);
  const flash = (t: string, bad = false) => { setMsg({ t, bad }); setTimeout(() => setMsg(null), 5000); };

  useEffect(() => { supabase.auth.getUser().then(({ data }) => setMe(data.user?.email ?? "")); }, []);
  useEffect(() => {
    (async () => {
      const [s, b, r] = await Promise.all([
        supabase.from("staff").select("*").eq("status", "active").eq("in_scope", true).order("full_name"),
        supabase.from("branches").select("*").order("name"),
        supabase.from("targets").select("*").order("start_date"),
      ]);
      if (s.error || b.error || r.error) return flash("Could not load targets: " + (s.error || b.error || r.error)!.message, true);
      setStaff(s.data as Staff[]); setBranches(b.data as Branch[]); setRows(r.data as Row[]);
      const starts = (r.data as Row[]).filter((x) => x.kind === "deadline").map((x) => x.start_date);
      const from = [monthStart(t0, -1), ...starts].sort()[0];
      setDeals(await fetchAll<Deal>((a, z) => supabase.from("deals").select("counselor_owner_id,date_confirmation")
        .eq("initial_payment", "Yes").gte("date_confirmation", from).order("date_confirmation").range(a, z)).catch(() => []));
    })();
  }, [tick, reload, t0]);

  const retained = (id: string, from: string, to: string) => deals.filter((d) => d.counselor_owner_id === id && d.date_confirmation >= from && d.date_confirmation <= to).length;
  const name = (id: string) => staff.find((s) => s.id === id)?.full_name ?? id;

  return (<>
    <div className="top"><div><h1>Targets</h1>
      <div className="sub">Set retainment targets here. The staff, branch-manager and boss emails read them on every run – the next email shows what you save.</div></div><LiveBadge /></div>
    {msg && <div className="card" style={{ marginBottom: 14, borderColor: msg.bad ? "var(--red)" : "var(--green)", color: msg.bad ? "var(--red)" : "var(--green)" }}>{msg.t}</div>}
    <BranchTargets branches={branches} retained={(code) => deals.filter((d) => d.date_confirmation >= monthStart(t0) && staff.some((s) => s.id === d.counselor_owner_id && s.branch === code)).length}
      onSaved={() => { flash("Branch targets saved."); setReload((x) => x + 1); }} onError={(e) => flash(e, true)} />
    <Monthly staff={staff} branches={branches} rows={rows} t0={t0} me={me} retained={retained}
      onSaved={(t) => { flash(t); setReload((x) => x + 1); }} onError={(e) => flash(e, true)} />
    <Deadlines staff={staff} rows={rows} t0={t0} me={me} retained={retained} name={name}
      onSaved={(t) => { flash(t); setReload((x) => x + 1); }} onError={(e) => flash(e, true)} />
    <p className="sub">Retained = deals with Initial Payment Confirmation “Yes”, counted on Date Confirmation, by Counselor Owner (same rule as the emails).
      Changes show in the next email (9:30 AM India / Canada staff emails, 3 PM reminders, boss report). Who changed what is saved with each target.</p>
  </>);
}

function BranchTargets({ branches, retained, onSaved, onError }: { branches: Branch[]; retained: (code: string) => number; onSaved: () => void; onError: (e: string) => void }) {
  const [v, setV] = useState<Record<string, string>>({});
  useEffect(() => { setV(Object.fromEntries(branches.map((b) => [b.code, String(b.monthly_target ?? "")]))); }, [branches]);
  const save = async () => {
    for (const b of branches) {
      const n = num(v[b.code] ?? "");
      if (n === null || n === b.monthly_target) continue;
      const { error } = await supabase.from("branches").update({ monthly_target: n }).eq("code", b.code);
      if (error) return onError("Branch target not saved: " + error.message);
    }
    onSaved();
  };
  return <div className="card" style={{ marginBottom: 14 }}>
    <h2>Branch monthly targets</h2>
    <div className="sub" style={{ marginBottom: 10 }}>Clients each branch must retain every month. Used in the branch-manager and boss reports, and to share out targets for counselors who have no personal target.</div>
    <div className="grid c3">{branches.map((b) => <div key={b.code}>
      <div className="sub">{b.name}</div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 4 }}>
        <input type="number" min={0} value={v[b.code] ?? ""} onChange={(e) => setV({ ...v, [b.code]: e.target.value })} style={{ width: 100 }} />
        <span className="sub">this month: <b>{retained(b.code)}</b> retained</span></div></div>)}</div>
    <button className="btn" style={{ width: "auto", marginTop: 12 }} onClick={save}>Save branch targets</button>
  </div>;
}

function Monthly({ staff, branches, rows, t0, me, retained, onSaved, onError }: {
  staff: Staff[]; branches: Branch[]; rows: Row[]; t0: string; me: string; retained: (id: string, f: string, t: string) => number;
  onSaved: (t: string) => void; onError: (e: string) => void }) {
  const [add, setAdd] = useState(0);
  const m0 = monthStart(t0, add);
  const mEnd = addDays(monthStart(t0, add + 1), -1);
  const inForce = (id: string) => rows.filter((r) => r.kind === "monthly" && r.staff_id === id && r.start_date <= m0 && (!r.end_date || r.end_date >= m0))
    .sort((a, b) => b.start_date.localeCompare(a.start_date))[0];
  const [v, setV] = useState<Record<string, string>>({});
  useEffect(() => { setV(Object.fromEntries(staff.map((s) => [s.id, inForce(s.id) ? String(inForce(s.id)!.target) : ""]))); }, [staff, rows, m0]); // eslint-disable-line react-hooks/exhaustive-deps

  // Same rule as the emails: people without a personal target share what is left of the branch target (OTC only if set).
  const auto = useMemo(() => {
    const out: Record<string, number> = {};
    for (const b of branches) {
      const br = staff.filter((s) => s.branch === b.code);
      const set = br.filter((s) => num(v[s.id] ?? "") !== null);
      const rest = br.filter((s) => num(v[s.id] ?? "") === null && !isOtc(s));
      const left = Math.max(0, (b.monthly_target ?? 0) - set.reduce((a, s) => a + (num(v[s.id]!) ?? 0), 0));
      rest.forEach((s) => (out[s.id] = Math.ceil(left / Math.max(1, rest.length))));
    }
    return out;
  }, [staff, branches, v]);

  const save = async () => {
    let n = 0;
    for (const s of staff) {
      const want = num(v[s.id] ?? ""); const cur = inForce(s.id);
      if ((cur?.target ?? null) === want) continue;
      const exact = rows.find((r) => r.kind === "monthly" && r.staff_id === s.id && r.start_date === m0);
      let error;
      if (want === null) {
        if (exact) ({ error } = await supabase.from("targets").delete().eq("id", exact.id));
        const older = rows.find((r) => r.kind === "monthly" && r.staff_id === s.id && r.start_date < m0 && (!r.end_date || r.end_date >= m0));
        if (!error && older) ({ error } = await supabase.from("targets").update({ end_date: addDays(m0, -1), updated_by: me, updated_at: new Date().toISOString() }).eq("id", older.id));
      } else if (exact) ({ error } = await supabase.from("targets").update({ target: want, updated_by: me, updated_at: new Date().toISOString() }).eq("id", exact.id));
      else ({ error } = await supabase.from("targets").insert({ kind: "monthly", staff_id: s.id, start_date: m0, end_date: null, target: want, updated_by: me }));
      if (error) return onError(`Not saved for ${s.full_name}: ${error.message}`);
      n++;
    }
    onSaved(n ? `Monthly targets saved (${n} changed) – from ${monthName(m0)} until you change them.` : "Nothing changed.");
  };

  const byBranch = branches.map((b) => [b, staff.filter((s) => s.branch === b.code)] as const).filter(([, p]) => p.length);
  return <div className="card" style={{ marginBottom: 14 }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
      <h2 style={{ margin: 0 }}>Personal monthly targets</h2>
      <div className="seg"><button className={add === 0 ? "on" : ""} onClick={() => setAdd(0)}>{monthName(monthStart(t0))}</button>
        <button className={add === 1 ? "on" : ""} onClick={() => setAdd(1)}>{monthName(monthStart(t0, 1))}</button></div></div>
    <div className="sub" style={{ margin: "8px 0 12px" }}>A number stays every month until you change it. Leave a box empty = automatic share of the branch target (shown in grey).</div>
    <div className="tbl"><table>
      <thead><tr><th className="l">Counselor</th><th>Target</th><th>Retained {monthName(m0).split(" ")[0]}</th><th className="l">Progress</th><th className="l">Set</th></tr></thead>
      <tbody>{byBranch.map(([b, people]) => [
        <tr key={b.code}><td className="l" colSpan={5}><b>{b.name}</b> <span className="sub">branch target {b.monthly_target}</span></td></tr>,
        ...people.map((s) => { const cur = inForce(s.id); const want = num(v[s.id] ?? ""); const goal = want ?? auto[s.id] ?? 0;
          const done = retained(s.id, m0, mEnd < t0 ? mEnd : t0);
          return <tr key={s.id}>
            <td className="l"><Link href={`/user?id=${s.id}`}>{s.full_name}</Link>{isOtc(s) && <span className="pill grey" style={{ marginLeft: 6 }}>OTC</span>}</td>
            <td><input type="number" min={0} value={v[s.id] ?? ""} placeholder={auto[s.id] !== undefined ? `auto ${auto[s.id]}` : "none"}
              onChange={(e) => setV({ ...v, [s.id]: e.target.value })} style={{ width: 90 }} /></td>
            <td><b>{done}</b>{goal ? <span className="sub"> / {goal}</span> : null}</td>
            <td className="l"><Bar done={done} target={goal} /></td>
            <td className="l sub">{cur ? `from ${monthName(cur.start_date)}${cur.updated_by ? " · " + cur.updated_by.split("@")[0] : ""}` : "automatic"}</td></tr>; })])}</tbody>
    </table></div>
    <button className="btn" style={{ width: "auto", marginTop: 12 }} onClick={save}>Save monthly targets for {monthName(m0)}</button>
  </div>;
}

function Deadlines({ staff, rows, t0, me, retained, name, onSaved, onError }: {
  staff: Staff[]; rows: Row[]; t0: string; me: string; retained: (id: string, f: string, t: string) => number; name: (id: string) => string;
  onSaved: (t: string) => void; onError: (e: string) => void }) {
  const [start, setStart] = useState(t0);
  const [end, setEnd] = useState(addDays(t0, 7));
  const [all, setAll] = useState("");
  const [v, setV] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const create = async () => {
    if (!start || !end || end < start) return onError("Choose a start date and a deadline on or after it.");
    const list = staff.map((s) => [s, num(v[s.id] ?? "")] as const).filter(([, n]) => n !== null);
    if (!list.length) return onError("Type a target for at least one person.");
    setBusy(true);
    for (const [s, n] of list) {
      const ex = rows.find((r) => r.kind === "deadline" && r.staff_id === s.id && r.start_date === start && r.end_date === end);
      const { error } = ex ? await supabase.from("targets").update({ target: n, updated_by: me, updated_at: new Date().toISOString() }).eq("id", ex.id)
        : await supabase.from("targets").insert({ kind: "deadline", staff_id: s.id, start_date: start, end_date: end, target: n, updated_by: me });
      if (error) { setBusy(false); return onError(`Not saved for ${s.full_name}: ${error.message}`); }
    }
    setBusy(false); setV({}); setAll("");
    onSaved(`Deadline target saved for ${list.length} people: ${nice(start)} → ${nice(end)}. It shows at the top of their staff email from ${nice(start)}.`);
  };

  const groups = useMemo(() => {
    const g: Record<string, Row[]> = {};
    rows.filter((r) => r.kind === "deadline").forEach((r) => (g[r.start_date + "|" + r.end_date] ??= []).push(r));
    return Object.entries(g).sort((a, b) => b[0].split("|")[1].localeCompare(a[0].split("|")[1]));
  }, [rows]);

  return <div className="card" style={{ marginBottom: 14 }}>
    <h2>Deadline targets</h2>
    <div className="sub" style={{ marginBottom: 12 }}>A short target with a date (like “17 retained by 10 December”). It shows at the top of the person's 9:30 email
      with the warning line until the deadline; the boss report lists who missed it on the next working day.</div>

    <div className="card" style={{ background: "var(--card-2)", marginBottom: 16 }}>
      <b>New deadline target</b>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "end", margin: "10px 0" }}>
        <label className="sub">Count retained from<br /><input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
        <label className="sub">Deadline (last day)<br /><input type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
        <label className="sub">Same number for everyone<br /><span style={{ display: "flex", gap: 6 }}>
          <input type="number" min={0} value={all} onChange={(e) => setAll(e.target.value)} style={{ width: 80 }} />
          <button className="btn ghost" onClick={() => setV(Object.fromEntries(staff.map((s) => [s.id, all])))}>Fill all</button></span></label>
      </div>
      <div className="grid c3" style={{ gap: 8 }}>{staff.map((s) => <label key={s.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <span>{s.full_name} <span className="sub">{BRANCH_NAME[s.branch]}</span></span>
        <input type="number" min={0} placeholder="–" value={v[s.id] ?? ""} onChange={(e) => setV({ ...v, [s.id]: e.target.value })} style={{ width: 80 }} /></label>)}</div>
      <button className="btn" style={{ width: "auto", marginTop: 12 }} disabled={busy} onClick={create}>Save deadline target</button>
      <span className="sub" style={{ marginLeft: 10 }}>Empty box = no deadline target for that person.</span>
    </div>

    {groups.length === 0 && <p className="sub">No deadline targets yet.</p>}
    {groups.map(([k, list]) => <DeadlineGroup key={k} k={k} list={list} t0={t0} me={me} retained={retained} name={name} onSaved={onSaved} onError={onError} />)}
  </div>;
}

function DeadlineGroup({ k, list, t0, me, retained, name, onSaved, onError }: {
  k: string; list: Row[]; t0: string; me: string; retained: (id: string, f: string, t: string) => number; name: (id: string) => string;
  onSaved: (t: string) => void; onError: (e: string) => void }) {
  const [s, e] = k.split("|");
  const state = t0 > e ? ["Ended", "grey"] : t0 < s ? ["Starts " + nice(s), "blue"] : ["Running", "green"];
  const [v, setV] = useState<Record<number, string>>({});
  const [sure, setSure] = useState(false);
  useEffect(() => { setV(Object.fromEntries(list.map((r) => [r.id, String(r.target)]))); }, [list]);
  const save = async () => {
    for (const r of list) {
      const n = num(v[r.id] ?? "");
      if (n === r.target) continue;
      const { error } = n === null ? await supabase.from("targets").delete().eq("id", r.id)
        : await supabase.from("targets").update({ target: n, updated_by: me, updated_at: new Date().toISOString() }).eq("id", r.id);
      if (error) return onError("Not saved: " + error.message);
    }
    onSaved("Deadline target updated.");
  };
  const remove = async () => {
    if (!sure) { setSure(true); setTimeout(() => setSure(false), 4000); return; }
    const { error } = await supabase.from("targets").delete().in("id", list.map((r) => r.id));
    if (error) return onError("Not deleted: " + error.message);
    onSaved(`Deadline ${nice(s)} → ${nice(e)} deleted.`);
  };
  const upto = t0 < e ? t0 : e;
  const sorted = [...list].sort((a, b) => retained(a.staff_id, s, upto) / Math.max(1, a.target) - retained(b.staff_id, s, upto) / Math.max(1, b.target));
  const hit = list.filter((r) => retained(r.staff_id, s, upto) >= r.target).length;
  return <div style={{ marginBottom: 16 }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
      <div><b>{nice(s)} → {nice(e)}</b> <span className={"pill " + state[1]}>{state[0]}</span> <span className="sub">{hit} of {list.length} reached</span></div>
      <div style={{ display: "flex", gap: 8 }}><button className="btn ghost" onClick={save}>Save changes</button>
        <button className="btn ghost" style={{ color: "var(--red)" }} onClick={remove}>{sure ? "Click again to delete" : "Delete"}</button></div></div>
    <div className="tbl"><table>
      <thead><tr><th className="l">Counselor</th><th>Target</th><th>Retained</th><th className="l">Progress</th><th className="l">Set by</th></tr></thead>
      <tbody>{sorted.map((r) => { const done = retained(r.staff_id, s, upto); return <tr key={r.id}>
        <td className="l"><Link href={`/user?id=${r.staff_id}`}>{name(r.staff_id)}</Link></td>
        <td><input type="number" min={0} value={v[r.id] ?? ""} placeholder="remove" onChange={(x) => setV({ ...v, [r.id]: x.target.value })} style={{ width: 80 }} /></td>
        <td><b className={done >= r.target ? "" : state[0] === "Ended" ? "bad" : ""}>{done}</b><span className="sub"> / {r.target}</span></td>
        <td className="l"><Bar done={done} target={r.target} /></td>
        <td className="l sub">{(r.updated_by ?? "").split("@")[0] || "–"}{r.note ? " · " + r.note : ""}</td></tr>; })}</tbody>
    </table></div>
  </div>;
}
