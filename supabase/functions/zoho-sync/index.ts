// Zoho -> Supabase sync engine (READ-ONLY on Zoho). Runs every 10 minutes from pg_cron (inside Supabase),
// so it does not depend on GitHub's unreliable scheduler. GitHub Actions remains for big backfills.
// Credentials live in table app_secrets (zoho_client_id, zoho_client_secret, zoho_refresh_token), written by the GitHub "Zoho sync" job.
// Body (optional JSON): { "attendance_from": "2026-10-01" }  -> backfill attendance from a date.
//                       { "converted_from": "2026-10-01" }  -> backfill converted leads from a date.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CRM = "https://www.zohoapis.in/crm/v8";
const OVERLAP_MS = 20 * 60_000;
const KARNAL = new Set(["1126240000016912014", "1126240000009158005", "1126240000010037001"]);
const IN_SCOPE_ROLES = new Set(["Counselor", "OTC Department", "Manager Canada Team", "Sales Canada Team", "Sales and Filings Coordinator"]);
const OUT_OF_SCOPE = new Set(["1126240000010037001", "1126240000001596001", "1126240000003225001"]);

const id = (x: any) => (x && typeof x === "object" ? x.id ?? null : null);
const dur = (r: any) => {
  if (r.Call_Duration_in_seconds != null) return Number(r.Call_Duration_in_seconds);
  const p = String(r.Call_Duration ?? "").split(":").map(Number);
  return p.length === 2 ? p[0] * 60 + p[1] : p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : 0;
};
const MODULES: Record<string, { table: string; fields: string; map: (r: any) => any; label: (r: any) => string }> = {
  Leads: { table: "leads", fields: "Full_Name, Email, Phone, Mobile, Country, Owner, Created_By, Modified_By, Lead_Source, Lead_Status, Created_Time, Modified_Time, Lead_Type, Office_Location",
    map: (r) => ({ id: r.id, full_name: r.Full_Name, email: r.Email, phone: r.Phone, mobile: r.Mobile, country: r.Country, owner_id: id(r.Owner),
      created_by_id: id(r.Created_By), modified_by_id: id(r.Modified_By), lead_source: r.Lead_Source, lead_status: r.Lead_Status,
      created_time: r.Created_Time, modified_time: r.Modified_Time, lead_type: r.Lead_Type, office_location: r.Office_Location }), label: (r) => `New lead: ${r.full_name ?? ""}` },
  Calls: { table: "calls", fields: "Subject, Owner, Created_By, Call_Type, Outgoing_Call_Status, Call_Start_Time, Call_Duration, Call_Duration_in_seconds, What_Id, $se_module, Created_Time, Modified_Time, Description, Who_Id",
    map: (r) => ({ id: r.id, subject: r.Subject, owner_id: id(r.Owner), created_by_id: id(r.Created_By), call_type: r.Call_Type, call_status: r.Outgoing_Call_Status,
      call_start_time: r.Call_Start_Time, duration_sec: dur(r), what_id: id(r.What_Id), se_module: r.$se_module, created_time: r.Created_Time, modified_time: r.Modified_Time,
      description: r.Description, who_id: id(r.Who_Id) }),
    label: (r) => `Call: ${r.subject ?? ""}` },
  Tasks: { table: "tasks", fields: "Subject, Owner, Created_By, Status, Priority, Due_Date, Closed_Time, What_Id, $se_module, Created_Time, Modified_Time, Who_Id",
    map: (r) => ({ id: r.id, subject: r.Subject, owner_id: id(r.Owner), created_by_id: id(r.Created_By), status: r.Status, priority: r.Priority, due_date: r.Due_Date,
      closed_time: r.Closed_Time, what_id: id(r.What_Id), se_module: r.$se_module, created_time: r.Created_Time, modified_time: r.Modified_Time, who_id: id(r.Who_Id) }),
    label: (r) => `Task: ${r.subject ?? ""}` },
  Notes: { table: "notes", fields: "Created_By, Parent_Id, Created_Time, Modified_Time, Note_Content",
    map: (r) => ({ id: r.id, created_by_id: id(r.Created_By), parent_id: id(r.Parent_Id), parent_module: r.Parent_Id?.module?.api_name ?? null, created_time: r.Created_Time,
      modified_time: r.Modified_Time, note_content: r.Note_Content }),
    label: () => "Note added" },
  Deals: { table: "deals", fields: "Deal_Name, Owner, Counselor_Owner, Created_By, Modified_By, Stage, Amount, Date_Confirmation, Initial_Payment_Confirmation, Created_Time, Modified_Time, " +
      "Visa_Type, Visa_Category, Location, Office_Location, Pipeline, Payment_Currency, Full_Payment3, Initial_Payment2, Second_Payment2, Second_Payment_Confermation, " +
      "Other_Payment_Amount1, Other_Payment_Confirmation, Reason_For_Loss__s, Retained_Date, Retained, Payment_Mode, SP_2_Inst, SP_1_Inst_Confermation, SP_3_Inst, SP_2_Inst_Confermation, SP_4_Inst, SP_3_Inst_Confermation, " +
      "Contact_Name, Group_Code, Initial_Payment_Request, Reason_of_loss, NOC_Balance, Second_Payment_Date_Confirmation",
    map: (r) => ({ id: r.id, deal_name: r.Deal_Name, owner_id: id(r.Owner), counselor_owner_id: id(r.Counselor_Owner), created_by_id: id(r.Created_By), modified_by_id: id(r.Modified_By),
      stage: r.Stage, amount: r.Amount, date_confirmation: r.Date_Confirmation, initial_payment: r.Initial_Payment_Confirmation, created_time: r.Created_Time, modified_time: r.Modified_Time,
      visa_type: r.Visa_Type, visa_category: r.Visa_Category, visa_country: r.Location, office_location: r.Office_Location, pipeline: r.Pipeline, currency: r.Payment_Currency,
      full_payment: r.Full_Payment3, initial_amount: r.Initial_Payment2, second_amount: r.Second_Payment2, second_payment_conf: r.Second_Payment_Confermation,
      other_amount: r.Other_Payment_Amount1, other_payment_conf: r.Other_Payment_Confirmation, reason_for_loss: r.Reason_For_Loss__s, retained_date: r.Retained_Date, retained: r.Retained,
      payment_mode: r.Payment_Mode, sp2: r.SP_2_Inst, sp2_conf: r.SP_1_Inst_Confermation, sp3: r.SP_3_Inst, sp3_conf: r.SP_2_Inst_Confermation, sp4: r.SP_4_Inst, sp4_conf: r.SP_3_Inst_Confermation,
      contact_id: id(r.Contact_Name), group_code: r.Group_Code, initial_payment_request: r.Initial_Payment_Request, reason_of_loss: r.Reason_of_loss,
      noc_balance: r.NOC_Balance, second_payment_date: r.Second_Payment_Date_Confirmation }),
    label: (r) => `Deal: ${r.deal_name ?? ""} (${r.stage ?? ""})` },
  // 23 Dec 2026 (Mannveer): everything the emails read from Zoho – client contacts and meetings too (migration 0012)
  Contacts: { table: "contacts", fields: "Full_Name, Email, Phone, Mobile, Owner, Created_By, Created_Time, Modified_Time",
    map: (r) => ({ id: r.id, full_name: r.Full_Name, email: r.Email, phone: r.Phone, mobile: r.Mobile, owner_id: id(r.Owner), created_by_id: id(r.Created_By),
      created_time: r.Created_Time, modified_time: r.Modified_Time }), label: (r) => `New contact: ${r.full_name ?? ""}` },
  Events: { table: "meetings", fields: "Event_Title, Owner, Created_By, Start_DateTime, End_DateTime, What_Id, Who_Id, $se_module, Created_Time, Modified_Time",
    map: (r) => ({ id: r.id, subject: r.Event_Title, owner_id: id(r.Owner), created_by_id: id(r.Created_By), start_time: r.Start_DateTime, end_time: r.End_DateTime,
      what_id: id(r.What_Id), who_id: id(r.Who_Id), se_module: r.$se_module, created_time: r.Created_Time, modified_time: r.Modified_Time }),
    label: (r) => `Meeting: ${r.subject ?? ""}` },
};

// ---------- Zoho auth (access token cached in app_secrets so we stay far under Zoho's token limits)
const secrets = async () => Object.fromEntries(((await sb.from("app_secrets").select("name,value")).data ?? []).map((r: any) => [r.name, r.value]));
// One-time swap: a fresh grant code (with new scopes) put in app_secrets.zoho_grant_code becomes the new refresh token.
async function swapGrant(s: Record<string, string>) {
  if (!s.zoho_grant_code) return s;
  const u = new URL("https://accounts.zoho.in/oauth/v2/token");
  u.search = new URLSearchParams({ code: s.zoho_grant_code, client_id: s.zoho_client_id, client_secret: s.zoho_client_secret, grant_type: "authorization_code" }).toString();
  const j = await (await fetch(u, { method: "POST" })).json();
  await sb.from("app_secrets").delete().eq("name", "zoho_grant_code");
  if (!j.refresh_token) throw new Error("Grant code swap failed: " + JSON.stringify(j).slice(0, 200));
  const expires = String(Date.now() + (j.expires_in ?? 3600) * 1000);
  await sb.from("app_secrets").upsert([{ name: "zoho_refresh_token", value: j.refresh_token }, { name: "zoho_access_token", value: j.access_token }, { name: "zoho_access_expires", value: expires }]);
  return { ...s, zoho_refresh_token: j.refresh_token, zoho_access_token: j.access_token, zoho_access_expires: expires, zoho_grant_code: "" };
}
async function token(s: Record<string, string>) {
  const exp = Number(s.zoho_access_expires ?? 0);
  if (s.zoho_access_token && Date.now() < exp - 120_000) return s.zoho_access_token;
  if (!s.zoho_client_id || !s.zoho_client_secret || !s.zoho_refresh_token) throw new Error("Zoho credentials not in app_secrets yet (run the GitHub 'Zoho sync' once)");
  const u = new URL("https://accounts.zoho.in/oauth/v2/token");
  u.search = new URLSearchParams({ refresh_token: s.zoho_refresh_token, client_id: s.zoho_client_id, client_secret: s.zoho_client_secret, grant_type: "refresh_token" }).toString();
  const j = await (await fetch(u, { method: "POST" })).json();
  if (!j.access_token) throw new Error("Zoho auth failed: " + JSON.stringify(j).slice(0, 200));
  const expires = Date.now() + (j.expires_in ?? 3600) * 1000;
  await sb.from("app_secrets").upsert([{ name: "zoho_access_token", value: j.access_token }, { name: "zoho_access_expires", value: String(expires) }]);
  return j.access_token as string;
}
async function coql(tok: string, query: string) {
  const out: any[] = [];
  for (let offset = 0; offset < 100_000; offset += 2000) {
    const r = await fetch(`${CRM}/coql`, { method: "POST", headers: { Authorization: `Zoho-oauthtoken ${tok}`, "Content-Type": "application/json" },
      body: JSON.stringify({ select_query: `${query} limit ${offset}, 2000` }) });
    if (r.status === 204) break;
    const j = await r.json();
    if (!r.ok) throw new Error(`COQL ${r.status}: ${JSON.stringify(j).slice(0, 200)}`);
    out.push(...(j.data ?? []));
    if (!j.info?.more_records) break;
  }
  return out;
}
const zt = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "+00:00");
async function upsert(table: string, rows: any[], onConflict = "id") {
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await sb.from(table).upsert(rows.slice(i, i + 500), { onConflict });
    if (error) throw new Error(`${table}: ${error.message}`);
  }
}

// ---------- parts
async function syncStaff(tok: string) {
  const teams = Object.fromEntries(((await sb.from("teams").select("*")).data ?? []).map((t: any) => [t.role_name, t]));
  const rows: any[] = [];
  for (let page = 1; page < 10; page++) {
    // AllUsers (23 Dec 2026): deactivated users are updated too (status 'disabled'), so the dashboard never shows them as active
    const j = await (await fetch(`${CRM}/users?type=AllUsers&page=${page}&per_page=200`, { headers: { Authorization: `Zoho-oauthtoken ${tok}` } })).json();
    for (const u of j.users ?? []) {
      const role = u.role?.name ?? ""; const t = teams[role] ?? { team: "Other", office: "India" };
      const office = role.includes("Canada") ? "Canada" : t.office;
      rows.push({ id: u.id, full_name: String(u.full_name ?? "").replace(/[ .]+$/, ""), email: String(u.email ?? "").toLowerCase(), role_id: u.role?.id, role_name: role,
        profile_name: u.profile?.name, team: t.team, office, branch: office === "Canada" ? "surrey" : KARNAL.has(u.id) ? "karnal" : "ludhiana",
        tz: office === "Canada" ? "America/Vancouver" : "Asia/Kolkata", status: u.status, in_scope: IN_SCOPE_ROLES.has(role) && !OUT_OF_SCOPE.has(u.id), updated_at: new Date().toISOString() });
    }
    if (!j.info?.more_records) break;
  }
  if (rows.length) await upsert("staff", rows);
  return rows.length;
}

async function syncModule(tok: string, mod: string, now: Date, events: any[]) {
  const m = MODULES[mod];
  const st = (await sb.from("sync_state").select("cursor").eq("module", mod).maybeSingle()).data;
  const start = st?.cursor ? new Date(new Date(st.cursor).getTime() - OVERLAP_MS) : new Date(now.getTime() - 2 * 86400_000);
  const raw = await coql(tok, `select ${m.fields} from ${mod} where (Modified_Time >= '${zt(start)}' and Modified_Time <= '${zt(now)}') order by Modified_Time asc`);
  const rows = raw.map(m.map);
  if (rows.length) await upsert(m.table, rows);
  const fresh = start.getTime() + OVERLAP_MS;
  for (const r of rows) {
    const ct = r.created_time ? new Date(r.created_time).getTime() : 0;
    if (ct >= fresh) events.push({ module: m.table, record_id: r.id, at: r.created_time, action: "created", label: m.label(r).slice(0, 100),
      staff_id: mod === "Calls" ? r.owner_id : (r.created_by_id ?? r.owner_id) });
  }
  await sb.from("sync_state").upsert({ module: mod, cursor: now.toISOString(), last_run: now.toISOString(), last_rows: rows.length, last_error: null });
  return rows.length;
}

// Zoho's normal Leads query hides CONVERTED leads, so a lead that is created and converted to a deal between two
// syncs was never copied (27 leads in Dec 2026). This copies converted leads by their conversion time.
async function syncConvertedLeads(tok: string, since: Date, until: Date) {
  const m = MODULES.Leads;
  const raw = await coql(tok, `select ${m.fields} from Leads where (Converted__s = true and Converted_Date_Time between '${zt(since)}' and '${zt(until)}')`);
  const rows = raw.map(m.map);
  if (rows.length) await upsert(m.table, rows);
  return rows.length;
}

async function refreshOpenCalls(tok: string) {
  const m = MODULES.Calls;
  const rows = (await coql(tok, `select ${m.fields} from Calls where Outgoing_Call_Status in ('Scheduled','Overdue')`)).map(m.map);
  if (rows.length) await upsert("calls", rows);
  return rows.length;
}

const KEEP = ["Status", "FirstIn", "LastOut", "TotalHours", "WorkingHours", "ShiftName", "ShiftStartTime", "ShiftEndTime", "Early_In", "Late_In", "Early_Out", "Late_Out", "OverTime", "DeviationTime"];
const fmtDate = (d: Date) => `${String(d.getUTCDate()).padStart(2, "0")}-${["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][d.getUTCMonth()]}-${d.getUTCFullYear()}`;
async function syncAttendance(tok: string, from: Date, to: Date) {
  let total = 0;
  for (let a = new Date(from); a <= to; a = new Date(a.getTime() + 15 * 86400_000)) {
    const b = new Date(Math.min(a.getTime() + 14 * 86400_000, to.getTime()));
    for (let start = 1; start < 2000; start += 200) {
      const u = `https://people.zoho.in/people/api/attendance/getUserReport?sdate=${fmtDate(a)}&edate=${fmtDate(b)}&dateFormat=dd-MMM-yyyy&startIndex=${start}`;
      const j = await (await fetch(u, { headers: { Authorization: `Zoho-oauthtoken ${tok}` } })).json();
      let res = j?.result ?? j?.response?.result ?? [];
      if (!Array.isArray(res)) res = res.result ?? [];
      const rows: any[] = [];
      for (const r of res) {
        const email = String(r.employeeDetails?.["mail id"] ?? "").toLowerCase();
        if (!email) continue;
        for (const [day, det] of Object.entries<any>(r.attendanceDetails ?? {})) {
          const raw = Object.fromEntries(KEEP.filter((k) => det[k] !== undefined).map((k) => [k, det[k]]));
          const present = det.FirstIn && det.FirstIn !== "-";
          rows.push({ email, day, status: present ? "Present" : (det.Status || null), first_in: det.FirstIn ?? null, last_out: det.LastOut ?? null,
            total_hours: det.TotalHours ?? null, working_hours: det.WorkingHours ?? null, shift: det.ShiftName ?? null, shift_start: det.ShiftStartTime ?? null,
            early_in: det.Early_In ?? null, late_in: det.Late_In ?? null, early_out: det.Early_Out ?? null, late_out: det.Late_Out ?? null, overtime: det.OverTime ?? null,
            raw, synced_at: new Date().toISOString() });
        }
      }
      if (rows.length) await upsert("attendance", rows, "email,day");
      total += rows.length;
      if (res.length < 200) break;
    }
  }
  return total;
}

// ---------- Zoho Sign requests (read-only) -> sign_requests, last 3 days (23 Dec 2026)
async function syncSign(tok: string, now: Date) {
  const since = now.getTime() - 3 * 86400_000; const rows: any[] = [];
  for (let idx = 1; idx < 5000; idx += 100) {
    const data = { page_context: { row_count: 100, start_index: idx, sort_column: "created_time", sort_order: "DESC" } };
    const r = await fetch(`https://sign.zoho.in/api/v1/requests?data=${encodeURIComponent(JSON.stringify(data))}`, { headers: { Authorization: `Zoho-oauthtoken ${tok}` } });
    if (!r.ok) throw new Error(`Sign ${r.status}: ${(await r.text()).slice(0, 150)}`);
    const j = await r.json(); const reqs = j.requests ?? [];
    for (const q of reqs) {
      if (Number(q.created_time) < since) continue;
      rows.push({ id: String(q.request_id), name: q.request_name, owner_email: String(q.owner_email ?? q.owner?.owner_email ?? "").toLowerCase(), status: q.request_status,
        created_time: new Date(Number(q.created_time)).toISOString(), modified_time: q.modified_time ? new Date(Number(q.modified_time)).toISOString() : null });
    }
    if (!j.page_context?.has_more_rows || !reqs.length || Number(reqs[reqs.length - 1].created_time) < since) break;
  }
  if (rows.length) await upsert("sign_requests", rows);
  return rows.length;
}

// ---------- Sent report emails (Zoho Mail Sent folder -> email_log). Read-only on Zoho Mail.
const MAIL = "https://mail.zoho.in/api/accounts/4729951000000002002";
const SENT_FOLDER = "4729951000000002022";
const unesc = (x: string) => String(x ?? "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const addrs = (x: string) => (unesc(x).match(/[\w.+-]+@[\w.-]+/g) ?? []).map((a) => a.toLowerCase());
function kindOf(subj: string): string | null {
  if (/^(re|fwd?):/i.test(subj)) return null;
  if (/^\[(COPY|TEST|DRAFT)/i.test(subj)) return "copy";   // copies / tests / level 3+ drafts sent only to Mannveer – not real staff emails
  if (/preview/i.test(subj)) return "preview";
  if (/Pending Activities/i.test(subj)) return "reminder_3pm";
  if (/Branch Manager Daily Report/i.test(subj)) return "branch";
  if (/Daily Sales Team CRM Report/i.test(subj)) return "boss";
  if (/Retainment Target Result/i.test(subj)) return "target";   // separate deadline result email (runbook 12.8, from 11 Dec 2026)
  if (/Daily CRM Report|Your Week/i.test(subj)) return "staff_daily";
  return null;
}
async function syncEmails(tok: string, maxContent = 40) {
  const h = { Authorization: `Zoho-oauthtoken ${tok}` };
  const r = await fetch(`${MAIL}/messages/view?folderId=${SENT_FOLDER}&limit=200&start=1&fields=messageId,subject,toAddress,ccAddress,sentDateInGMT,receivedTime`, { headers: h });
  const j = await r.json();
  if (!r.ok || !Array.isArray(j.data)) throw new Error("Zoho Mail read failed (needs ZohoMail.messages.READ): " + JSON.stringify(j).slice(0, 160));
  const msgs = j.data.filter((m: any) => kindOf(unesc(m.subject)));
  if (!msgs.length) return 0;
  const ids = msgs.map((m: any) => String(m.messageId));
  const have = new Set(((await sb.from("email_log").select("message_id").in("message_id", ids)).data ?? []).map((x: any) => x.message_id));
  const staff = Object.fromEntries(((await sb.from("staff").select("id,email")).data ?? []).filter((x: any) => x.email).map((x: any) => [x.email.toLowerCase(), x.id]));
  let n = 0;
  for (const m of msgs) {
    const mid = String(m.messageId);
    if (have.has(mid) || n >= maxContent) continue;
    const subject = unesc(m.subject); const to = addrs(m.toAddress); const cc = m.ccAddress === "Not Provided" ? [] : addrs(m.ccAddress);
    let html: string | null = null;
    try {
      const c = await (await fetch(`${MAIL}/folders/${SENT_FOLDER}/messages/${mid}/content`, { headers: h })).json();
      html = c?.data?.content ?? null;
    } catch { /* keep the row without HTML */ }
    const kind = kindOf(subject)!;
    const { error } = await sb.from("email_log").insert({ message_id: mid, sent_at: new Date(Number(m.receivedTime ?? mid.slice(0, 13))).toISOString(), kind, staff_id: staff[to[0]] ?? null,
      to_addr: to.join(", "), cc_addr: cc.join(", ") || null, subject, test_mode: kind === "preview" || to.every((a) => a === "mannveer@surreyic.com"), html });
    if (!error) n++;
  }
  return n;
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const s0 = await secrets();
  if (!s0.sync_key || url.searchParams.get("key") !== s0.sync_key) return new Response("forbidden", { status: 403 });
  const body = await req.json().catch(() => ({}));
  const now = new Date(); const t0 = Date.now();
  const { data: run } = await sb.from("sync_runs").insert({ source: body.source ?? "supabase-10min" }).select("id").single();
  const counts: Record<string, number> = {}; const errors: string[] = []; const events: any[] = [];
  const step = async (name: string, fn: () => Promise<number>) => {
    try { counts[name] = await fn(); } catch (e) { errors.push(`${name}: ${String((e as Error).message ?? e).slice(0, 200)}`); }
  };
  try {
    const tok = await token(await swapGrant(s0));
    if (body.emails_only) {
      await step("emails", () => syncEmails(tok, Number(body.max ?? 60)));
    } else if (body.converted_from) {
      await step("converted_leads", () => syncConvertedLeads(tok, new Date(body.converted_from + "T00:00:00Z"), now));
    } else if (body.attendance_from) {
      await step("attendance", () => syncAttendance(tok, new Date(body.attendance_from + "T00:00:00Z"), new Date(now.getTime() + 5.5 * 3600_000)));
    } else {
      for (const mod of Object.keys(MODULES)) await step(mod, () => syncModule(tok, mod, now, events));
      await step("converted_leads", () => syncConvertedLeads(tok, new Date(now.getTime() - 2 * 86400_000), now));
      await step("open_calls", () => refreshOpenCalls(tok));
      await step("first_touch", async () => (await sb.rpc("refresh_first_touch", { p_since: new Date(now.getTime() - 45 * 86400_000).toISOString() })).data ?? 0);
      // attendance for the last 3 days every run (check-ins change during the day)
      await step("attendance", () => syncAttendance(tok, new Date(now.getTime() - 3 * 86400_000), new Date(now.getTime() + 5.5 * 3600_000)));
      if (now.getUTCMinutes() < 10) await step("staff", () => syncStaff(tok));   // staff list once an hour
      if (now.getUTCMinutes() < 10) await step("sign", () => syncSign(tok, now));  // Zoho Sign requests once an hour
      await step("emails", () => syncEmails(tok, 25));                          // sent report emails -> Emails tab
      if (events.length) await sb.from("live_events").insert(events.slice(-300));
    }
  } catch (e) { errors.push(String((e as Error).message ?? e)); }
  counts.ms = Date.now() - t0;
  await sb.from("sync_runs").update({ finished_at: new Date().toISOString(), ok: errors.length === 0, rows: counts, error: errors.join("\n") || null }).eq("id", run?.id);
  return Response.json({ ok: !errors.length, counts, errors });
});
