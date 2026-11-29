// Surrey AI assistant. Free LLM (Google Gemini free tier by default; any OpenAI-compatible API works).
// Reads live dashboard data through a READ-ONLY SQL tool (ai_query). Only boss/admin logins can use it.
// Secrets (Supabase -> Edge Functions -> Secrets):
//   GEMINI_API_KEY  (free: aistudio.google.com/apikey)
//   optional: AI_BASE_URL, AI_API_KEY, AI_MODEL to use another provider (Groq, OpenRouter...).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
// Free AI providers, tried in order. If one is busy (503/429/slow) the next one answers.
//   Google Gemini (GEMINI_API_KEY, free)  +  optional Groq (GROQ_API_KEY, free, very fast)  +  optional custom (AI_BASE_URL/AI_API_KEY/AI_MODEL)
type Prov = { name: string; base: string; key: string; models: string[] };
const PROVIDERS: Prov[] = [];
if (Deno.env.get("AI_BASE_URL") && Deno.env.get("AI_API_KEY")) PROVIDERS.push({ name: "custom", base: Deno.env.get("AI_BASE_URL")!, key: Deno.env.get("AI_API_KEY")!, models: [Deno.env.get("AI_MODEL") ?? ""] });
if (Deno.env.get("GEMINI_API_KEY")) PROVIDERS.push({ name: "gemini", base: "https://generativelanguage.googleapis.com/v1beta/openai", key: Deno.env.get("GEMINI_API_KEY")!,
  models: [...new Set([Deno.env.get("AI_MODEL") ?? "gemini-3.1-flash-lite", "gemini-3.1-flash-lite", "gemini-3.8-flash", "gemini-flash-lite-latest"])] });
if (Deno.env.get("GROQ_API_KEY")) PROVIDERS.push({ name: "groq", base: "https://api.groq.com/openai/v1", key: Deno.env.get("GROQ_API_KEY")!,
  models: ["llama-3.3-70b-versatile", "openai/gpt-oss-120b"] });
const KEY = PROVIDERS.length ? "ok" : "";
let MODEL = "";
let preferred = 0;   // index into the flat (provider, model) list that last worked
const CHAIN = PROVIDERS.flatMap((p) => p.models.filter(Boolean).map((m) => ({ p, m })));
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };

const SCHEMA = `
You are "Surrey AI", the analytics assistant inside the Surrey Immigration team dashboard. You talk to the bosses/admins.
Answer like a sharp business analyst: direct, short, numbers first, simple English (Indian business context). Use markdown tables/bullets when useful.
ALWAYS get facts with the run_sql tool before answering data questions. Never invent numbers. If data is missing, say so.
You can run several queries. Postgres SQL, SELECT only, max 300 rows returned (aggregate in SQL!). Use at most 2 queries: prefer ONE well-built query (case_summary / daily_stats / staff_totals are fastest).

TODAY: {{today}} (India time). India staff work in Asia/Kolkata, Canada staff in America/Vancouver.
Convert times: (ts at time zone 'Asia/Kolkata')::date for India days.

TABLES (all ids are Zoho ids as text):
- staff(id, full_name, email, role_name, team, office, branch, tz, status, in_scope, warning_level, warning_note)
    team: Counselor, Branch Manager, Marketing, Filing Head, Filing Team, Accounts, Front Desk, Coordinator, Leadership
    branch: ludhiana, karnal, surrey (Canada). in_scope = part of daily warning emails.
- branches(code, name, office, tz, manager_id, monthly_target)  -- monthly retained-clients target
- leads(id, full_name, email, phone, mobile, country, owner_id, created_by_id, modified_by_id, lead_source, lead_status, created_time, modified_time, first_touch)
    owner_id = assigned to; created_by_id = who created it; first_touch = first call (not cancelled) or note on the lead.
- lead_touch view = leads + contact_state ('ontime' = contacted within 24h, 'late', 'never') + response_hours
- calls(id, subject, owner_id, created_by_id, call_type ['Outbound','Inbound','Missed'], call_status ['Completed','Scheduled','Overdue','Cancelled'], call_start_time, duration_sec, what_id (lead id), created_time)
    Count calls by OWNER (Aircall logs calls as created by Mannveer). A logged call = any call except Missed/Cancelled/Scheduled/Overdue (matches Zoho). "Connected" = duration_sec > 0.
- tasks(id, subject, owner_id, created_by_id, status ['Not Started','In Progress','Completed',...], priority, due_date, closed_time, what_id, created_time)
- notes(id, created_by_id, parent_id (lead/deal id), parent_module, created_time)
- deals(id, deal_name, owner_id, counselor_owner_id, stage, date_confirmation, initial_payment ['Yes'=retained], retained_date, retained,
        visa_type, visa_category, visa_country, office_location ['Ludhiana','Karnal','Canada'], pipeline, currency ['Indian Rupee','CAD Dollar','GBP Pounds','AUS Dollar'],
        full_payment (total fee), initial_amount, second_amount, second_payment_conf, other_amount, other_payment_conf, reason_for_loss, payment_mode, created_time, modified_time)
    stages: Signed Agreement, Document Request, Document Received, File Ready to lodge, File Submitted., Biometric Appointment Done, Biometric letter received,
            Submission Letter Received, Caseworker Assigned, Application in process, Second Payment Request, Second Payment Received,
            Appoved (=approved, misspelt in Zoho), Refusal, Hold, Closed by Ourside.
- deal_money view = deals + cur, booked (full fee), collected (sum of confirmed payments), outcome ['Approved','Refused','On hold','Closed','In progress']
    MONEY RULE: never add different currencies together. Always group by currency. Zoho has no expense data, so "profit" can only be shown as
    booked fees vs collected vs pending (booked - collected); say that clearly.
    Refusal rate = Refused / (Refused + Approved). Count cases by stage from the deals table (all deals, including ones with no currency).
- attendance(email, day, status ['Present','Absent','Weekend','Holiday',...], first_in, last_out, total_hours, working_hours, shift, late_in, early_out)  -- Zoho People (times in India time), join staff on lower(email)
- sign_requests(id, name, owner_email, status, created_time)  -- Zoho Sign
- email_log(id, sent_at, kind, staff_id, to_addr, subject, test_mode)  -- report emails sent
- user_events view (sid = staff id, ts, kind) -- every CRM action, used for "active time"
FUNCTIONS you can call in SQL:
- daily_stats(from date, to date) -> per staff per day: leads_assigned, leads_created, leads_contacted_24h, leads_untouched, lead_updates, calls_made (logged), calls_connected,
    call_minutes, calls_scheduled, calls_missed, calls_cancelled, notes, tasks_created, tasks_completed, deals_created, deal_updates, retained, active_minutes, first_activity, last_activity
- staff_totals() -> all-time per staff: leads_owned, leads_created, owned_never_contacted, open_tasks, overdue_tasks, calls_total, notes_total, deals_counselor, retained_total, last_activity
- open_items() -> per staff now: overdue_tasks, overdue_calls, untouched_leads_24h, open_tasks
- case_summary(from date, to date, staff text) -> dim, k1, k2, deals, booked, collected (dims: stage, outcome, currency, visa, office, counselor, counselor_money, hold_reason, month, month_outcome, country)
SCORE used on the leaderboard: +3 lead contacted ≤24h, +20 retained, +5 deal created, +2 task completed, +1 call logged, +1 note, −3 lead never contacted, −1 per overdue task/call.
Business rules: a counselor must contact every new lead within 24 hours; leads now owned by Reema (marketing) don't count against the previous owner.
Always show names (join staff), not ids. Keep answers under ~250 words unless asked for detail. End with one useful follow-up suggestion when it fits.`;

const TOOLS = [{ type: "function", function: { name: "run_sql", description: "Run one read-only Postgres SELECT on the Surrey dashboard database. Returns JSON rows (max 300).",
  parameters: { type: "object", properties: { sql: { type: "string", description: "A single SELECT (or WITH ... SELECT) statement" }, why: { type: "string", description: "One short line: what this query checks" } }, required: ["sql"] } } }];

async function llm(messages: any[], final: boolean, deadline: number) {
  let lastErr = "";
  const order = [...CHAIN.slice(preferred), ...CHAIN.slice(0, preferred)];
  for (const { p, m } of order) {
    const left = deadline - Date.now();
    if (left < 4000) break;
    const body: any = { model: m, messages, temperature: 0.2, tools: TOOLS };
    if (final) body.tool_choice = "none";
    if (p.name === "gemini" && !m.includes("lite")) body.reasoning_effort = "low";
    try {
      const r = await fetch(`${p.base}/chat/completions`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${p.key}` },
        body: JSON.stringify(body), signal: AbortSignal.timeout(Math.min(20_000, left)) });
      const raw = await r.json();
      const j = Array.isArray(raw) ? raw[0] : raw;
      if (r.ok && j?.choices) { MODEL = `${p.name}/${m}`; preferred = CHAIN.findIndex((x) => x.p === p && x.m === m); return j.choices[0]?.message; }
      lastErr = j?.error?.message ?? JSON.stringify(j).slice(0, 200);
    } catch (e) { lastErr = String((e as Error).message ?? e); }
    console.log(`${p.name}/${m} failed: ${lastErr.slice(0, 90)} -> next`);
  }
  throw new Error("The free AI service is busy right now — please ask again in a minute. (" + lastErr.slice(0, 100) + ")");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const json = (b: any, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
  try {
    const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    const { data: u } = await sb.auth.getUser(token);
    const email = u?.user?.email?.toLowerCase();
    if (!email) return json({ error: "Please sign in again." }, 401);
    const { data: adm } = await sb.from("admins").select("email").ilike("email", email).maybeSingle();
    if (!adm) return json({ error: "Only boss/admin accounts can use the AI." }, 403);
    if (!KEY) return json({ error: "AI key missing. Add GEMINI_API_KEY (or GROQ_API_KEY) in Supabase → Edge Functions → Secrets." }, 500);

    const body = await req.json();
    const history = (body.messages ?? []).slice(-12).map((m: any) => ({ role: m.role === "user" ? "user" : "assistant", content: String(m.content ?? "").slice(0, 4000) }));
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    const ctx = body.context ? `\nThe user is currently looking at: ${String(body.context).slice(0, 300)}` : "";
    const messages: any[] = [{ role: "system", content: SCHEMA.replace("{{today}}", today) + ctx }, ...history];
    const steps: any[] = []; const t0 = Date.now(); const deadline = t0 + 85_000;
    for (let i = 0; i < 4 && Date.now() - t0 < 55_000; i++) {
      const m = await llm(messages, false, deadline - 15_000);
      console.log(`round ${i} ${Date.now() - t0}ms model=${MODEL} tools=${(m?.tool_calls ?? []).length}`);
      if (!m) throw new Error("Empty answer from AI");
      const calls = m.tool_calls ?? [];
      if (!calls.length) return json({ answer: m.content ?? "", steps, model: MODEL });
      messages.push({ role: "assistant", content: m.content ?? "", tool_calls: calls });
      for (const c of calls.slice(0, 3)) {
        let args: any = {}; try { args = JSON.parse(c.function?.arguments ?? "{}"); } catch { /* ignore */ }
        const { data, error } = await sb.rpc("ai_query", { q: String(args.sql ?? "") });
        const rows = error ? { error: error.message } : data;
        steps.push({ why: args.why ?? "", sql: args.sql, rows: Array.isArray(rows) ? rows.length : 0, error: error?.message });
        messages.push({ role: "tool", tool_call_id: c.id, content: JSON.stringify(rows).slice(0, 20000) });
      }
      for (const c of calls.slice(3)) messages.push({ role: "tool", tool_call_id: c.id, content: "skipped: too many queries at once" });
    }
    messages.push({ role: "user", content: "Answer now with the data you already have. No more queries." });
    const last = await llm(messages, true, deadline);
    return json({ answer: last?.content ?? "I could not finish that analysis.", steps, model: MODEL });
  } catch (e) {
    console.log("error", String(e));
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
