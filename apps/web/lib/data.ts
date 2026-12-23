import { supabase } from "./supabase";

export type Staff = {
  id: string; full_name: string; email: string; role_name: string; team: string; office: string;
  branch: string; tz: string; in_scope: boolean; warning_level: number; warning_note: string | null; status: string;
};
export type Day = {
  staff_id: string; day: string;
  leads_assigned: number; leads_created: number; leads_contacted_24h: number; leads_untouched: number; lead_updates: number;
  calls_made: number; call_minutes: number; calls_scheduled: number; calls_missed: number; calls_cancelled: number;
  notes: number; tasks_created: number; tasks_completed: number; deals_created: number; deal_updates: number; retained: number;
  active_minutes: number; first_activity: string | null; last_activity: string | null; calls_connected: number;
};
export type Open = { staff_id: string; overdue_tasks: number; overdue_calls: number; untouched_leads_24h: number; open_tasks: number };
export type Branch = { code: string; name: string; office: string; tz: string; manager_id: string; monthly_target: number };

export const SUM_KEYS = ["leads_assigned", "leads_created", "leads_contacted_24h", "leads_untouched", "lead_updates", "calls_made",
  "call_minutes", "calls_scheduled", "calls_missed", "calls_cancelled", "notes", "tasks_created", "tasks_completed",
  "deals_created", "deal_updates", "retained", "active_minutes", "calls_connected"] as const;
export type SumKey = typeof SUM_KEYS[number];
export type Totals = Record<SumKey, number> & { days_active: number };

// ---------- dates (India time is the default "today")
export const fmt = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }); // yyyy-mm-dd
export const addDays = (s: string, n: number) => { const d = new Date(s + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const today = () => fmt(new Date());

export type PeriodKey = "today" | "yesterday" | "week" | "month" | "last30" | "lastmonth" | "custom";
export const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: "today", label: "Today" }, { key: "yesterday", label: "Yesterday" }, { key: "week", label: "This week" },
  { key: "month", label: "This month" }, { key: "lastmonth", label: "Last month" }, { key: "last30", label: "Last 30 days" },
  { key: "custom", label: "Custom" },
];
export function periodRange(p: PeriodKey, custom?: { from: string; to: string }): { from: string; to: string } {
  const t = today();
  const dow = new Date(t + "T12:00:00Z").getUTCDay(); // 0 = Sun
  switch (p) {
    case "today": return { from: t, to: t };
    case "yesterday": return { from: addDays(t, -1), to: addDays(t, -1) };
    case "week": return { from: addDays(t, -((dow + 6) % 7)), to: t };
    case "month": return { from: t.slice(0, 8) + "01", to: t };
    case "lastmonth": { const end = addDays(t.slice(0, 8) + "01", -1); return { from: end.slice(0, 8) + "01", to: end }; }
    case "last30": return { from: addDays(t, -29), to: t };
    default: return custom ?? { from: t, to: t };
  }
}
export function daysBetween(from: string, to: string) {
  const out: string[] = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out;
}

// ---------- fetch
/** Supabase returns max 1000 rows per request: page through everything so totals are never cut short. */
export async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: any; error: any }>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < 100; i++) {
    const { data, error } = await page(i * 1000, i * 1000 + 999);
    if (error) throw error;
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}
export async function loadStaff(): Promise<Staff[]> {
  const { data, error } = await supabase.from("staff").select("*").eq("status", "active").order("full_name");
  if (error) throw error; return data as Staff[];
}
/** Everyone incl. deactivated users (23 Dec 2026): branch totals keep the retained clients of former staff. */
export async function loadStaffAll(): Promise<Staff[]> {
  const { data, error } = await supabase.from("staff").select("*").order("full_name");
  if (error) throw error; return data as Staff[];
}
export async function loadBranches(): Promise<Branch[]> {
  const { data, error } = await supabase.from("branches").select("*").order("name");
  if (error) throw error; return data as Branch[];
}
export async function loadDays(from: string, to: string): Promise<Day[]> {
  return fetchAll<Day>((a, b) => supabase.rpc("daily_stats", { p_from: from, p_to: to }).range(a, b));
}
export async function loadOpen(): Promise<Record<string, Open>> {
  const data = await fetchAll<Open>((a, b) => supabase.rpc("open_items").range(a, b));
  return Object.fromEntries(data.map((o) => [o.staff_id, o]));
}

// ---------- maths
export function emptyTotals(): Totals { const t: any = { days_active: 0 }; SUM_KEYS.forEach((k) => (t[k] = 0)); return t; }
export function totalsBy(days: Day[], key: (d: Day) => string | undefined): Record<string, Totals> {
  const out: Record<string, Totals> = {};
  for (const d of days) {
    const k = key(d); if (!k) continue;
    const t = (out[k] ??= emptyTotals());
    SUM_KEYS.forEach((s) => (t[s] += Number(d[s]) || 0));
    if (Number(d.active_minutes) > 0) t.days_active += 1;
  }
  return out;
}

// Performance score (shown on the site with this exact explanation).
export const SCORE_RULES = [
  ["Lead contacted within 24h", "+3 each"], ["Client retained (payment confirmed)", "+20 each"], ["New deal", "+5 each"],
  ["Task completed", "+2 each"], ["Call logged", "+1 each"], ["Note added", "+1 each"],
  ["Lead never contacted", "−3 each"], ["Overdue task / call (right now)", "−1 each"],
] as const;
export function score(t: Totals, o?: Open) {
  const s = t.leads_contacted_24h * 3 + t.retained * 20 + t.deals_created * 5 + t.tasks_completed * 2 + t.calls_made + t.notes
    - t.leads_untouched * 3 - (o ? o.overdue_tasks + o.overdue_calls : 0);
  return Math.round(s);
}
export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null);
export const mins = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h ${Math.round(m % 60)}m` : `${Math.round(m)}m`);
export const BRANCH_NAME: Record<string, string> = { ludhiana: "Ludhiana", karnal: "Karnal", surrey: "Surrey (Canada)" };
export const TEAMS = ["Counselor", "Branch Manager", "Marketing", "Filing Head", "Filing Team", "Accounts", "Front Desk", "Coordinator", "Leadership"];

// ---------- all-time totals, mixes, heatmap
export type AllTime = { staff_id: string; leads_owned: number; leads_created: number; owned_never_contacted: number; owned_contacted: number;
  open_tasks: number; overdue_tasks: number; calls_total: number; notes_total: number; deals_counselor: number; retained_total: number; last_activity: string | null };
export async function loadAllTime(): Promise<Record<string, AllTime>> {
  const data = await fetchAll<AllTime>((a, b) => supabase.rpc("staff_totals").range(a, b));
  return Object.fromEntries(data.map((x) => [x.staff_id, x]));
}
export type Mix = { dim: string; label: string; n: number };
export async function loadMix(from: string, to: string, staff?: string): Promise<Mix[]> {
  return fetchAll<Mix>((a, b) => supabase.rpc("lead_breakdown", { p_from: from, p_to: to, p_staff: staff ?? null }).range(a, b));
}
export async function loadHourly(from: string, to: string): Promise<{ staff_id: string; hour: number; n: number }[]> {
  return fetchAll<any>((a, b) => supabase.rpc("hourly_activity", { p_from: from, p_to: to }).range(a, b));
}
export const ZOHO = "https://crm.zoho.in/crm/org60059564997/tab/";
export const when = (s: string | null | undefined, tz = "Asia/Kolkata") =>
  s ? new Date(s).toLocaleString("en-IN", { timeZone: tz, day: "2-digit", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "–";
export const gap = (a: string | null, b: string | null) => {
  if (!a || !b) return null; const h = (new Date(b).getTime() - new Date(a).getTime()) / 36e5;
  return h < 1 ? `${Math.max(0, Math.round(h * 60))} min` : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} days`;
};
export function downloadCsv(name: string, rows: Record<string, any>[]) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  const esc = (v: any) => { const s = v === null || v === undefined ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" }));
  a.download = name + ".csv"; a.click();
}
export const PALETTE = ["#c8102e", "#2563eb", "#7c3aed", "#059669", "#d97706", "#0891b2", "#db2777", "#ea580c", "#65a30d", "#64748b"];

// ---------- cases & money
export type CaseRow = { dim: string; k1: string; k2: string | null; deals: number; booked: number | null; collected: number | null };
export async function loadCases(from?: string, to?: string, staff?: string): Promise<CaseRow[]> {
  const data = await fetchAll<any>((a, b) => supabase.rpc("case_summary", { p_from: from ?? null, p_to: to ?? null, p_staff: staff ?? null }).range(a, b));
  return data.map((r) => ({ ...r, booked: Number(r.booked ?? 0), collected: Number(r.collected ?? 0) }));
}
export const CUR_SYMBOL: Record<string, string> = { "Indian Rupee": "₹", "CAD Dollar": "C$", "GBP Pounds": "£", "AUS Dollar": "A$", "US Dollar": "$", Unknown: "" };
export const money = (n: number, cur = "Indian Rupee") => {
  const s = CUR_SYMBOL[cur] ?? "";
  if (cur === "Indian Rupee") { if (Math.abs(n) >= 1e7) return `${s}${(n / 1e7).toFixed(2)} Cr`; if (Math.abs(n) >= 1e5) return `${s}${(n / 1e5).toFixed(2)} L`; }
  return `${s}${Math.round(n).toLocaleString("en-IN")}`;
};
export const OUTCOME_COLORS: Record<string, string> = { Approved: "#059669", Refused: "#c8102e", "On hold": "#d97706", Closed: "#64748b", "In progress": "#2563eb" };
export const STAGE_ORDER = ["Signed Agreement", "Document Request", "Document Received", "File Ready to lodge", "File Submitted.", "Biometric Appointment Done",
  "Biometric letter received", "Submission Letter Received", "Caseworker Assigned", "Application in process", "Second Payment Request", "Second Payment Received",
  "Appoved", "Refusal", "Hold", "Closed by Ourside"];
export const CASE_PERIODS = [["all", "All time"], ["month", "This month"], ["3m", "Last 3 months"], ["6m", "Last 6 months"], ["year", "This year"]] as const;
export function caseRange(k: string): { from?: string; to?: string } {
  const t = today();
  if (k === "month") return { from: t.slice(0, 8) + "01", to: t };
  if (k === "3m") return { from: addDays(t, -91), to: t };
  if (k === "6m") return { from: addDays(t, -182), to: t };
  if (k === "year") return { from: t.slice(0, 4) + "-01-01", to: t };
  return {};
}
