"use client";
import { PERIODS, PeriodKey, TEAMS, BRANCH_NAME } from "@/lib/data";

export type F = { period: PeriodKey; from: string; to: string; branch: string; team: string };
export default function Filters({ f, set, hideTeam }: { f: F; set: (f: F) => void; hideTeam?: boolean }) {
  return (
    <div className="filters">
      <div className="seg">{PERIODS.map((p) =>
        <button key={p.key} className={f.period === p.key ? "on" : ""} onClick={() => set({ ...f, period: p.key })}>{p.label}</button>)}</div>
      {f.period === "custom" && <>
        <input type="date" value={f.from} onChange={(e) => set({ ...f, from: e.target.value })} />
        <input type="date" value={f.to} onChange={(e) => set({ ...f, to: e.target.value })} /></>}
      <select value={f.branch} onChange={(e) => set({ ...f, branch: e.target.value })}>
        <option value="">All branches</option>
        {Object.entries(BRANCH_NAME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      {!hideTeam && <select value={f.team} onChange={(e) => set({ ...f, team: e.target.value })}>
        <option value="">All roles</option>{TEAMS.map((t) => <option key={t}>{t}</option>)}
      </select>}
    </div>
  );
}
