// Zoho People sends every check-in / check-out in India time, also for the Surrey office. Canada staff are shown in Surrey
// time (Mannveer, 24 Dec 2026; same rule as the daily emails). BC stays on UTC-7 all year since March 2026, so Surrey is always
// India time minus 12 h 30 min. Fixed on purpose: older browsers still think BC goes back to UTC-8 in winter.
const SURREY_BEHIND_INDIA_MIN = 750;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const p2 = (n: number) => String(n).padStart(2, "0");

/** "10-Dec-2026 09:33 PM" -> UTC-based ms of that wall clock, or null. */
function parse(v?: string | null): number | null {
  const m = /^(\d{1,2})-([A-Z][a-z]{2})-(\d{4}) (\d{1,2}):(\d{2}) (AM|PM)$/.exec((v ?? "").trim());
  if (!m || !MON.includes(m[2])) return null;
  return Date.UTC(+m[3], MON.indexOf(m[2]), +m[1], (+m[4] % 12) + (m[6] === "PM" ? 12 : 0), +m[5]);
}
/** "09:00 AM" -> minutes after midnight, or null. */
function clock(v?: string | null): number | null {
  const m = /^(\d{1,2}):(\d{2}) (AM|PM)$/.exec((v ?? "").trim());
  return m ? ((+m[1] % 12) + (m[3] === "PM" ? 12 : 0)) * 60 + +m[2] : null;
}
const surrey = (v?: string | null) => { const t = parse(v); return t === null ? null : new Date(t - SURREY_BEHIND_INDIA_MIN * 60_000); };
const text = (d: Date) => { const h = d.getUTCHours();
  return `${p2(d.getUTCDate())}-${MON[d.getUTCMonth()]}-${d.getUTCFullYear()} ${p2(h % 12 || 12)}:${p2(d.getUTCMinutes())} ${h < 12 ? "AM" : "PM"}`; };
const hhmm = (min: number) => (min > 0 ? `${p2(Math.floor(min / 60))}:${p2(min % 60)}` : null);

/** Attendance row as it should be shown. India: unchanged. Canada: Surrey times, and late / left early counted from the real
 *  Surrey time (Zoho's own Late_In / Early_Out are 1 hour off there because Zoho still uses UTC-8). */
export function localAttendance<T extends Record<string, any>>(a: T, branch?: string): T {
  if (!a || branch !== "surrey") return a;
  const i = surrey(a.first_in), o = surrey(a.last_out), start = clock(a.shift_start), end = clock(a.shift_end);
  const diff = (d: Date, min: number) => Math.round((d.getTime() - Date.parse(a.day + "T00:00:00Z")) / 60_000) - min;
  return { ...a, first_in: i ? text(i) : a.first_in, last_out: o ? text(o) : a.last_out,
    late_in: i && start !== null ? hhmm(diff(i, start)) : null, early_out: o && end !== null ? hhmm(-diff(o, end)) : null };
}
