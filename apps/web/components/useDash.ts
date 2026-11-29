"use client";
import { useEffect, useMemo, useState } from "react";
import { useLive } from "./Shell";
import { F } from "./Filters";
import { AllTime, Day, Open, Staff, loadAllTime, loadDays, loadOpen, loadStaff, periodRange, today } from "@/lib/data";

/** Loads staff + daily stats + open items for the filter, and reloads on every live change. */
export function useDash(initial?: Partial<F>) {
  const [f, setF] = useState<F>({ period: "today", from: today(), to: today(), branch: "", team: "", ...initial });
  const { tick } = useLive();
  const range = useMemo(() => periodRange(f.period, { from: f.from, to: f.to }), [f.period, f.from, f.to]);
  const [staff, setStaff] = useState<Staff[]>([]); const [days, setDays] = useState<Day[]>([]);
  const [open, setOpen] = useState<Record<string, Open>>({}); const [allTime, setAllTime] = useState<Record<string, AllTime>>({}); const [err, setErr] = useState(""); const [loading, setLoading] = useState(true);
  useEffect(() => {
    let alive = true;
    Promise.all([loadStaff(), loadDays(range.from, range.to), loadOpen(), loadAllTime()])
      .then(([s, d, o, a]) => { if (alive) { setStaff(s); setDays(d); setOpen(o); setAllTime(a); setErr(""); } })
      .catch((e) => alive && setErr(e.message ?? String(e)))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [range.from, range.to, tick]);
  const shown = staff.filter((s) => (!f.branch || s.branch === f.branch) && (!f.team || s.team === f.team));
  return { f, setF, range, staff, shown, days, open, allTime, err, loading };
}
