// Zoho CRM workflow webhook -> Supabase (instant sync).
// Zoho calls: POST https://<project>.supabase.co/functions/v1/zoho-webhook?key=<WEBHOOK_SECRET>&module=Leads&id=<record id>
// The function re-reads that one record from Zoho (READ-ONLY) and saves it.
// Secrets (Supabase -> Edge Functions -> Secrets): WEBHOOK_SECRET, ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET
// (refresh token is read from table app_secrets, saved there by the first Zoho sync)
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const id = (x: any) => (x && typeof x === "object" ? x.id ?? null : null);
const dur = (r: any) => {
  if (r.Call_Duration_in_seconds != null) return Number(r.Call_Duration_in_seconds);
  const p = String(r.Call_Duration ?? "").split(":").map(Number);
  return p.length === 2 ? p[0] * 60 + p[1] : p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : 0;
};

const MAP: Record<string, [string, (r: any) => any]> = {
  Leads: ["leads", (r) => ({ id: r.id, full_name: r.Full_Name, owner_id: id(r.Owner), created_by_id: id(r.Created_By),
    modified_by_id: id(r.Modified_By), lead_source: r.Lead_Source, lead_status: r.Lead_Status,
    created_time: r.Created_Time, modified_time: r.Modified_Time })],
  Calls: ["calls", (r) => ({ id: r.id, subject: r.Subject, owner_id: id(r.Owner), created_by_id: id(r.Created_By),
    call_type: r.Call_Type, call_status: r.Outgoing_Call_Status, call_start_time: r.Call_Start_Time, duration_sec: dur(r),
    what_id: id(r.What_Id), se_module: r.$se_module, created_time: r.Created_Time, modified_time: r.Modified_Time })],
  Tasks: ["tasks", (r) => ({ id: r.id, subject: r.Subject, owner_id: id(r.Owner), created_by_id: id(r.Created_By),
    status: r.Status, priority: r.Priority, due_date: r.Due_Date, closed_time: r.Closed_Time, what_id: id(r.What_Id),
    se_module: r.$se_module, created_time: r.Created_Time, modified_time: r.Modified_Time })],
  Notes: ["notes", (r) => ({ id: r.id, created_by_id: id(r.Created_By), parent_id: id(r.Parent_Id),
    parent_module: r.Parent_Id?.module?.api_name ?? null, created_time: r.Created_Time })],
  Deals: ["deals", (r) => ({ id: r.id, deal_name: r.Deal_Name, owner_id: id(r.Owner), counselor_owner_id: id(r.Counselor_Owner),
    created_by_id: id(r.Created_By), modified_by_id: id(r.Modified_By), stage: r.Stage, amount: r.Amount,
    date_confirmation: r.Date_Confirmation, initial_payment: r.Initial_Payment_Confirmation,
    created_time: r.Created_Time, modified_time: r.Modified_Time })],
};

let token = "", tokenExp = 0;
async function zohoToken() {
  if (token && Date.now() < tokenExp - 60_000) return token;
  const refresh = Deno.env.get("ZOHO_REFRESH_TOKEN") ||
    (await sb.from("app_secrets").select("value").eq("name", "zoho_refresh_token").maybeSingle()).data?.value;
  if (!refresh) throw new Error("Zoho not connected yet (run the Zoho sync once)");
  const u = new URL("https://accounts.zoho.in/oauth/v2/token");
  u.search = new URLSearchParams({ refresh_token: refresh, client_id: Deno.env.get("ZOHO_CLIENT_ID")!,
    client_secret: Deno.env.get("ZOHO_CLIENT_SECRET")!, grant_type: "refresh_token" }).toString();
  const j = await (await fetch(u, { method: "POST" })).json();
  if (!j.access_token) throw new Error("Zoho auth failed");
  token = j.access_token; tokenExp = Date.now() + (j.expires_in ?? 3600) * 1000;
  return token;
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (url.searchParams.get("key") !== Deno.env.get("WEBHOOK_SECRET")) return new Response("forbidden", { status: 403 });
  let module = url.searchParams.get("module") ?? "", rid = url.searchParams.get("id") ?? "";
  if (!rid && req.method === "POST") {           // also accept form/json bodies from Zoho
    const t = await req.text();
    try { const j = JSON.parse(t); module ||= j.module; rid = j.id; }
    catch { const f = new URLSearchParams(t); module ||= f.get("module") ?? ""; rid = f.get("id") ?? ""; }
  }
  const m = MAP[module];
  if (!m || !/^\d+$/.test(rid)) return new Response("bad request", { status: 400 });
  try {
    const r = await fetch(`https://www.zohoapis.in/crm/v8/${module}/${rid}`, { headers: { Authorization: `Zoho-oauthtoken ${await zohoToken()}` } });
    if (r.status === 204) return new Response("gone", { status: 200 });
    const rec = (await r.json()).data?.[0];
    if (!rec) return new Response("not found", { status: 200 });
    const row = m[1](rec);
    const { error } = await sb.from(m[0]).upsert(row);
    if (error) throw error;
    const isNew = row.created_time && row.modified_time && row.created_time === row.modified_time;
    await sb.from("live_events").insert({ module: m[0], record_id: rid, action: isNew ? "created" : "updated",
      staff_id: module === "Calls" ? row.owner_id : (row.modified_by_id ?? row.created_by_id ?? row.owner_id),
      label: `${isNew ? "New" : "Updated"} ${module.slice(0, -1).toLowerCase()}: ${(row.full_name ?? row.subject ?? row.deal_name ?? "").slice(0, 80)}` });
    return Response.json({ ok: true, module, id: rid });
  } catch (e) {
    await sb.from("sync_runs").insert({ source: "webhook", ok: false, error: String(e).slice(0, 500), finished_at: new Date().toISOString() });
    return new Response("error", { status: 500 });
  }
});
