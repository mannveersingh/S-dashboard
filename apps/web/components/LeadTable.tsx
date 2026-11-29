"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { ZOHO, downloadCsv, when } from "@/lib/data";
import { useLive } from "./Shell";

export type LeadFilter = {
  owner?: string; creator?: string; either?: string; owners?: string[];
  from?: string; to?: string; contact?: "" | "never" | "late" | "ontime"; source?: string; status?: string; q?: string;
};
const SEL = "id,full_name,email,phone,mobile,lead_source,lead_status,owner_id,created_by_id,created_time,first_touch,contact_state,response_hours";

function build(f: LeadFilter, count = true) {
  let q = supabase.from("lead_touch").select(SEL, count ? { count: "exact" } : undefined);
  if (f.owner) q = q.eq("owner_id", f.owner);
  if (f.creator) q = q.eq("created_by_id", f.creator);
  if (f.either) q = q.or(`owner_id.eq.${f.either},created_by_id.eq.${f.either}`);
  if (f.owners?.length) q = q.in("owner_id", f.owners);
  if (f.from) q = q.gte("created_time", f.from + "T00:00:00+05:30");
  if (f.to) q = q.lte("created_time", f.to + "T23:59:59+05:30");
  if (f.contact) q = q.eq("contact_state", f.contact);
  if (f.source) q = q.eq("lead_source", f.source);
  if (f.status) q = q.eq("lead_status", f.status);
  if (f.q) { const s = f.q.replace(/[,()*%]/g, " ").trim(); if (s) q = q.or(`full_name.ilike.*${s}*,email.ilike.*${s}*,phone.ilike.*${s}*,mobile.ilike.*${s}*`); }
  return q.order("created_time", { ascending: false });
}

export default function LeadTable({ f, names, pageSize = 50, title, exportName = "leads" }:
  { f: LeadFilter; names: Record<string, string>; pageSize?: number; title?: string; exportName?: string }) {
  const { tick } = useLive();
  const [rows, setRows] = useState<any[]>([]); const [total, setTotal] = useState(0); const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true); const [err, setErr] = useState("");
  const key = JSON.stringify(f);
  useEffect(() => setPage(0), [key]);
  useEffect(() => {
    let alive = true; setLoading(true);
    build(f).range(page * pageSize, page * pageSize + pageSize - 1).then(({ data, count, error }) => {
      if (!alive) return; if (error) setErr(error.message); else { setRows(data ?? []); setTotal(count ?? 0); setErr(""); } setLoading(false);
    });
    return () => { alive = false; };
  }, [key, page, tick]);
  const exportAll = async () => {
    const out: any[] = [];
    for (let i = 0; i < 20; i++) { const { data } = await build(f, false).range(i * 1000, i * 1000 + 999); if (!data?.length) break; out.push(...data); if (data.length < 1000) break; }
    downloadCsv(exportName, out.map((r) => ({ Name: r.full_name, Phone: r.phone, Mobile: r.mobile, Email: r.email, Source: r.lead_source,
      Status: r.lead_status, Owner: names[r.owner_id] ?? r.owner_id, "Created by": names[r.created_by_id] ?? r.created_by_id,
      Created: when(r.created_time), "First contact": when(r.first_touch), "Response (hours)": r.response_hours, Contact: r.contact_state, "Zoho link": ZOHO + "Leads/" + r.id })));
  };
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div>
      <div className="top" style={{ marginBottom: 8 }}>
        <h2 style={{ margin: 0 }}>{title ?? "Leads"} <span className="sub">({total.toLocaleString()})</span></h2>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <button className="btn ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>‹</button>
          <span className="sub">Page {page + 1} / {pages}</span>
          <button className="btn ghost" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>›</button>
          <button className="btn ghost" onClick={exportAll}>⬇ Export CSV</button>
        </div>
      </div>
      {err && <div className="bad">{err}</div>}
      <div className="tbl" style={{ maxHeight: 560, opacity: loading ? 0.5 : 1 }}><table>
        <thead><tr>{["Lead", "Phone", "Email", "Source", "Status", "Owner", "Created by", "Created", "First contact"].map((h) => <th key={h} className="l">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id}>
            <td className="l"><a target="_blank" rel="noreferrer" href={ZOHO + "Leads/" + r.id}><b>{r.full_name || "—"}</b></a></td>
            <td className="l">{r.phone || r.mobile ? <a href={`tel:${r.mobile || r.phone}`}>{r.mobile || r.phone}</a> : <span className="muted">–</span>}
              {r.phone && r.mobile && r.phone !== r.mobile && <div className="sub">{r.phone}</div>}</td>
            <td className="l">{r.email ? <a href={`mailto:${r.email}`}>{r.email}</a> : <span className="muted">–</span>}</td>
            <td className="l">{r.lead_source ?? "–"}</td>
            <td className="l">{r.lead_status ? <span className="pill grey">{r.lead_status}</span> : "–"}</td>
            <td className="l"><Link href={`/user?id=${r.owner_id}`}>{names[r.owner_id] ?? "—"}</Link></td>
            <td className="l">{names[r.created_by_id] ?? "—"}</td>
            <td className="l">{when(r.created_time)}</td>
            <td className="l">{r.contact_state === "never" ? <span className="pill red">Never</span> :
              <><span className={"pill " + (r.contact_state === "ontime" ? "green" : "amber")}>{r.response_hours < 1 ? `${Math.round(r.response_hours * 60)} min` : `${r.response_hours} h`}</span>
                <div className="sub">{when(r.first_touch)}</div></>}</td>
          </tr>))}</tbody>
      </table>{!rows.length && !loading && <div className="empty">No leads match.</div>}</div>
    </div>);
}
