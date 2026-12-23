"use client";
import { useEffect, useMemo, useState } from "react";
import { useLive } from "./Shell";
import { F } from "./Filters";
import { AllTime, Day, Open, Staff, loadAllTime, loadDays, loadOpen, loadStaffAll, periodRange, today } from "@/lib/data";

/** Loads staff + daily stats + open items for the filter, and reloads on every live change. */
export function useDash(initial?: Partial<F>) {
  const [f, setF] = useState<F>({ period: "today", from: today(), to: today(), branch: "", team: "", ...initial });
  const { tick } = useLive();
  const range = useMemo(() => periodRange(f.period, { from: f.from, to: f.to }), [f.period, f.from, f.to]);
  const [everyone, setEveryone] = useState<Staff[]>([]); const [days, setDays] = useState<Day[]>([]);
  // `staff` = active people (lists, rankings); `everyone` also has deactivated people – only for branch totals (23 Dec 2026)
  const staff = useMemo(() => everyone.filter((s) => s.status === "active"), [everyone]);
  const [open, setOpen] = useState<Record<string, Open>>({}); const [allTime, setAllTime] = useState<Record<string, AllTime>>({}); const [err, setErr] = useState(""); const [loading, setLoading] = useState(true);
  useEffect(() => {
    let alive = true;
    Promise.all([loadStaffAll(), loadDays(range.from, range.to), loadOpen(), loadAllTime()])
      .then(([s, d, o, a]) => { if (alive) { setEveryone(s); setDays(d); setOpen(o); setAllTime(a); setErr(""); } })
      .catch((e) => alive && setErr(e.message ?? String(e)))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [range.from, range.to, tick]);
  const shown = staff.filter((s) => (!f.branch || s.branch === f.branch) && (!f.team || s.team === f.team));
  const shownAll = everyone.filter((s) => (!f.branch || s.branch === f.branch) && (!f.team || s.team === f.team));   // totals only
  return { f, setF, range, staff, everyone, shown, shownAll, days, open, allTime, err, loading };
}
