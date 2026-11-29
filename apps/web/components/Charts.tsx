"use client";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { PALETTE } from "@/lib/data";

export function Donut({ data, height = 200, colors }: { data: { label: string; n: number }[]; height?: number; colors?: Record<string, string> }) {
  const total = data.reduce((a, b) => a + b.n, 0);
  const top = [...data].sort((a, b) => b.n - a.n);
  const shown = top.slice(0, 7); const rest = top.slice(7).reduce((a, b) => a + b.n, 0);
  if (rest) shown.push({ label: "Other", n: rest });
  if (!total) return <div className="empty">No leads</div>;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "160px 1fr", gap: 12, alignItems: "center" }}>
      <div style={{ position: "relative", height }}>
        <ResponsiveContainer width="100%" height="100%"><PieChart>
          <Pie data={shown} dataKey="n" nameKey="label" innerRadius="62%" outerRadius="95%" stroke="none" paddingAngle={1}>
            {shown.map((d, i) => <Cell key={d.label} fill={colors?.[d.label] ?? PALETTE[i % PALETTE.length]} />)}
          </Pie><Tooltip formatter={(v: any) => [`${v} (${Math.round((v / total) * 100)}%)`, ""]} />
        </PieChart></ResponsiveContainer>
        <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", pointerEvents: "none" }}>
          <div style={{ textAlign: "center" }}><b style={{ fontSize: 20 }}>{total.toLocaleString()}</b><div className="sub">leads</div></div></div>
      </div>
      <div style={{ display: "grid", gap: 5 }}>{shown.map((d, i) => (
        <div key={d.label} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
          <i style={{ width: 10, height: 10, borderRadius: 3, background: colors?.[d.label] ?? PALETTE[i % PALETTE.length], flex: "none" }} />
          <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.label}</span>
          <b>{d.n}</b><span className="muted" style={{ width: 36, textAlign: "right" }}>{Math.round((d.n / total) * 100)}%</span>
        </div>))}</div>
    </div>);
}

export function Heatmap({ rows, hours = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21] }:
  { rows: { name: string; href?: string; cells: Record<number, number> }[]; hours?: number[] }) {
  const max = Math.max(1, ...rows.flatMap((r) => Object.values(r.cells)));
  if (!rows.length) return <div className="empty">No activity</div>;
  return (
    <div className="tbl" style={{ maxHeight: 420 }}><table className="heat">
      <thead><tr><th className="l">Team member</th>{hours.map((h) => <th key={h}>{h > 12 ? h - 12 : h}{h >= 12 ? "p" : "a"}</th>)}<th>Total</th></tr></thead>
      <tbody>{rows.map((r) => { const tot = Object.values(r.cells).reduce((a, b) => a + b, 0); return (
        <tr key={r.name}><td className="l">{r.href ? <a href={r.href}>{r.name}</a> : r.name}</td>
          {hours.map((h) => { const v = r.cells[h] ?? 0; return <td key={h} title={`${v} actions`} style={{ padding: 2 }}>
            <div style={{ height: 22, borderRadius: 4, background: v ? `rgba(200,16,46,${0.12 + 0.88 * (v / max)})` : "#f3f4f6", color: v / max > 0.5 ? "#fff" : "#4b5563", fontSize: 11, display: "grid", placeItems: "center" }}>{v || ""}</div></td>; })}
          <td><b>{tot}</b></td></tr>); })}</tbody>
    </table></div>);
}
export const CONTACT_COLORS = { "Within 24h": "#15803d", "After 24h": "#b45309", "Never contacted": "#C8102E" };
