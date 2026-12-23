// Aircall -> Supabase. Separate from zoho-sync on purpose: if Aircall breaks, Zoho keeps running (and the other way round).
// READ-ONLY on Aircall calls. The only thing it ever writes in Aircall is its own webhook (action "setup").
// Deploy with "Verify JWT" OFF: every action does its own check.
//   POST {"action":"sync"}   header x-sync-key    every 10 min from pg_cron (migration 0014). First run loads from START.
//   POST {"action":"setup"}  header x-sync-key    once: creates the Aircall webhook and saves its token in app_secrets.
//   POST ?action=webhook     token in the payload  live events from Aircall
//   POST {"action":"media","call_id":1,"kind":"recording"}  signed-in admin   returns a short-lived link for the player
//        + "download":true  same, but sends the file itself when it is not in our storage yet
// app_secrets: sync_key, aircall_api_id, aircall_api_token (added by Mannveer); aircall_webhook_id/_token (written by setup).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const API = "https://api.aircall.io";
const START = Date.parse("2026-12-01T00:00:00+05:30");   // Mannveer: everything from 1 Dec 2026
const HOUR = 3600_000, DAY = 24 * HOUR;
const RECHECK = 48 * HOUR;                               // recordings can appear up to 24 h after the call
const MEDIA_CAP = 800 * 1024 * 1024;                     // stop copying audio at 80% of the free 1 GB (then it plays from Aircall)
const MAX_FILE = 50 * 1024 * 1024;
const BUCKET = "aircall";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const iso = (s: any) => (s ? new Date(Number(s) * 1000).toISOString() : null);
const phoneKey = (p: any) => { const d = String(p ?? "").replace(/\D/g, ""); return d.length >= 10 ? d.slice(-10) : null; };
const norm = (s: any) => String(s ?? "").toLowerCase().replace(/[^a-z]/g, "");

type Secrets = Record<string, string>;
const secrets = async (): Promise<Secrets> => {
  const { data, error } = await sb.from("app_secrets").select("name,value");
  if (error) throw new Error("app_secrets: " + error.message);
  return Object.fromEntries((data ?? []).map((r: any) => [r.name, String(r.value).trim()]));
};
async function aircall(s: Secrets, path: string, init: RequestInit = {}) {
  if (!s.aircall_api_id || !s.aircall_api_token) throw new Error("aircall_api_id / aircall_api_token are not in app_secrets yet");
  for (let tries = 0; ; tries++) {
    const r = await fetch(API + path, { ...init, headers: { Authorization: "Basic " + btoa(`${s.aircall_api_id}:${s.aircall_api_token}`), "Content-Type": "application/json" } });
    if (r.status === 429 && tries < 1) { await sleep(20_000); continue; }   // 120 requests a minute per company
    if (!r.ok) throw new Error(`Aircall ${r.status} on ${path.split("?")[0]}: ${(await r.text()).slice(0, 150)}`);
    return await r.json();
  }
}
async function save(table: string, rows: any[]) {
  if (!rows.length) return;
  const { error } = await sb.from(table).upsert(rows);
  if (error) throw new Error(`${table}: ${error.message}`);
}

// recording_path / lead_id are never in this object, so a re-sync cannot wipe them
export const mapCall = (c: any) => ({
  id: c.id, direction: c.direction, status: c.status, started_at: iso(c.started_at), answered_at: iso(c.answered_at), ended_at: iso(c.ended_at),
  duration_sec: c.duration ?? 0, talk_sec: c.answered_at && c.ended_at ? Math.max(0, c.ended_at - c.answered_at) : 0,
  missed_reason: c.missed_call_reason ?? null, phone: c.raw_digits ?? null, phone_key: phoneKey(c.raw_digits),
  user_id: c.user?.id ?? null, number_id: c.number?.id ?? null,
  contact_name: [c.contact?.first_name, c.contact?.last_name].filter(Boolean).join(" ") || null,
  transferred_to: c.transferred_to?.name ?? c.external_transferred_to ?? null,
  tags: (c.tags ?? []).map((t: any) => t.name),
  comments: (c.comments ?? []).map((n: any) => ({ text: n.content, by: n.posted_by?.name ?? null, at: iso(n.posted_at) })),
  has_recording: !!c.recording, has_voicemail: !!c.voicemail, synced_at: new Date().toISOString(),
});

async function pages(s: Secrets, path: string, key: string, onPage: (rows: any[]) => Promise<void>) {
  let total = 0;
  for (let page = 1; page <= 200; page++) {
    const j = await aircall(s, `${path}${path.includes("?") ? "&" : "?"}per_page=50&page=${page}`);
    if (page === 1) total = j.meta?.total ?? 0;
    await onPage(j[key] ?? []);
    if (!j.meta?.next_page_link) break;
  }
  return total;
}
async function syncCalls(s: Secrets, from: number, to: number) {
  const seen = new Set<number>();
  const total = await pages(s, `/v1/calls?order=asc&fetch_contact=true&from=${Math.floor(from / 1000)}&to=${Math.floor(to / 1000)}`, "calls", async (rows) => {
    rows.forEach((c) => seen.add(c.id));
    await save("aircall_calls", rows.map(mapCall));
  });
  if (seen.size < total) throw new Error(`calls: Aircall says ${total}, copied ${seen.size}`);   // window is retried on the next run
  return seen.size;
}
async function syncPeople(s: Secrets, now: Date) {
  const nums: any[] = [], users: any[] = [], avail: Record<string, string> = {};
  await pages(s, "/v1/numbers", "numbers", async (r) => { nums.push(...r); });
  await pages(s, "/v2/users", "users", async (r) => { users.push(...r); });
  await pages(s, "/v1/users/availabilities", "users", async (r) => { r.forEach((u) => (avail[u.id] = u.availability)); });
  await save("aircall_numbers", nums.map((n) => ({ id: n.id, name: n.name, digits: n.digits, country: n.country, tz: n.time_zone, updated_at: now.toISOString() })));
  const staff = (await sb.from("staff").select("id,email,full_name,status")).data ?? [];
  const old = Object.fromEntries(((await sb.from("aircall_users").select("id,availability,staff_id")).data ?? []).map((u: any) => [u.id, u]));
  const match = (u: any) => {
    const mail = staff.find((x: any) => x.email && x.email.toLowerCase() === String(u.email ?? "").toLowerCase());
    if (mail) return mail.id;
    const same = staff.filter((x: any) => norm(x.full_name) === norm(u.name));
    const active = same.filter((x: any) => x.status === "active");
    return active.length === 1 ? active[0].id : same.length === 1 ? same[0].id : null;
  };
  await save("aircall_users", users.map((u) => ({ id: u.id, name: u.name, email: String(u.email ?? "").toLowerCase(), staff_id: match(u) ?? old[u.id]?.staff_id ?? null,
    availability: avail[u.id] ?? null, updated_at: now.toISOString() })));
  await save("aircall_status_log", users.filter((u) => avail[u.id] && avail[u.id] !== old[u.id]?.availability)
    .map((u) => ({ id: `poll-${u.id}-${now.getTime()}`, user_id: u.id, status: avail[u.id], at: now.toISOString() })));
  return users.length;
}

// Copies audio into the private bucket, newest first, until the time budget or the storage cap is reached.
async function syncMedia(s: Secrets, deadline: number, counts: Record<string, any>) {
  let used = Number((await sb.rpc("aircall_media_bytes")).data ?? 0), n = 0;
  const { data, error } = await sb.from("aircall_calls").select("id,started_at,has_recording,has_voicemail,recording_path,voicemail_path,media_tries")
    .or("and(has_recording.is.true,recording_path.is.null),and(has_voicemail.is.true,voicemail_path.is.null)")
    .lt("media_tries", 5).order("started_at", { ascending: false }).limit(60);
  if (error) throw new Error("media: " + error.message);
  let failed = 0;
  for (const c of data ?? []) {
    if (Date.now() > deadline) break;
    if (used >= MEDIA_CAP) { counts.storage_full = 1; break; }
    try {
      const { call } = await aircall(s, `/v1/calls/${c.id}`);   // links expire, so always ask for a fresh one
      const patch: any = {};
      for (const kind of ["recording", "voicemail"] as const) {
        if ((c as any)[kind + "_path"] || !call?.[kind]) continue;
        const r = await fetch(call[kind]);
        if (!r.ok) throw new Error(`download ${r.status}`);
        const buf = await r.arrayBuffer();
        if (!buf.byteLength || buf.byteLength > MAX_FILE) throw new Error(`file size ${buf.byteLength}`);
        const type = r.headers.get("content-type")?.startsWith("audio/") ? r.headers.get("content-type")! : "audio/mpeg";
        const path = `${String(c.started_at).slice(0, 7)}/${c.id}-${kind}.${type.includes("wav") ? "wav" : "mp3"}`;
        const up = await sb.storage.from(BUCKET).upload(path, buf, { contentType: type, upsert: true });
        if (up.error) throw new Error(up.error.message);
        patch[kind + "_path"] = path; patch[kind + "_bytes"] = buf.byteLength; used += buf.byteLength; n++;
      }
      await sb.from("aircall_calls").update({ ...patch, media_tries: c.media_tries + 1 }).eq("id", c.id);
    } catch (e) {
      failed++; console.error("media", c.id, String((e as Error).message));
      await sb.from("aircall_calls").update({ media_tries: c.media_tries + 1 }).eq("id", c.id);
    }
  }
  counts.storage_mb = Math.round(used / 1048576);
  if (failed) counts.media_failed = failed;
  return n;
}

// ---------- webhook
const EVENTS = ["call.created", "call.ringing_on_agent", "call.agent_declined", "call.answered", "call.transferred", "call.external_transferred", "call.unsuccessful_transfer",
  "call.hungup", "call.ended", "call.voicemail_left", "call.commented", "call.tagged", "call.untagged", "call.assigned", "call.archived",
  "message.sent", "message.received", "message.status_updated",
  "user.connected.v2", "user.disconnected.v2", "user.opened.v2", "user.closed.v2"];
const FULL = new Set(["call.ended", "call.voicemail_left", "call.commented", "call.tagged", "call.untagged"]);   // payload = final call object
const hookUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/aircall-sync?action=webhook`;
async function setup(s: Secrets) {
  if (s.aircall_webhook_id && s.aircall_webhook_token) return { ok: true, already: true };
  const { webhook: w } = await aircall(s, "/v1/webhooks", { method: "POST", body: JSON.stringify({ custom_name: "Surrey dashboard", url: hookUrl, events: EVENTS }) });
  if (!w?.token) throw new Error("Aircall did not return a webhook token");
  const { error } = await sb.from("app_secrets").upsert([{ name: "aircall_webhook_id", value: String(w.webhook_id) }, { name: "aircall_webhook_token", value: w.token }]);
  if (error) throw new Error("webhook was created but its token was not saved: " + error.message);
  return { ok: true, created: true };
}
async function checkWebhook(s: Secrets) {   // Aircall switches a webhook off after repeated failures: switch OUR webhook back on
  if (!s.aircall_webhook_id) return 0;
  const { webhook: w } = await aircall(s, `/v1/webhooks/${s.aircall_webhook_id}`);
  if (w?.active) return 1;
  await aircall(s, `/v1/webhooks/${s.aircall_webhook_id}`, { method: "PUT", body: JSON.stringify({ active: true, url: hookUrl, events: EVENTS }) });
  throw new Error("webhook had been switched off by Aircall; switched on again");
}
async function onWebhook(p: any, s: Secrets) {
  if (!s.aircall_webhook_token || p?.token !== s.aircall_webhook_token) return json({ error: "forbidden" }, 403);
  const d = p.data ?? {}, ev = String(p.event ?? ""), at = iso(p.timestamp) ?? new Date().toISOString();
  if (p.resource === "call" && d.id) {
    await save("aircall_call_events", [{ id: `${ev}-${d.id}-${d.user?.id ?? 0}-${p.timestamp}`, call_id: d.id, event: ev.replace("call.", ""), user_id: d.user?.id ?? null, at }]);
    if (FULL.has(ev) && d.status === "done") {
      const { has_recording, has_voicemail, contact_name, ...row } = mapCall(d);   // these may still be missing here: only ever add them
      await save("aircall_calls", [{ ...row, ...(has_recording && { has_recording }), ...(has_voicemail && { has_voicemail }), ...(contact_name && { contact_name }) }]);
    }
  } else if (p.resource === "message" && d.id) {
    const t = d.sent_at ?? d.created_at;
    const row: any = { id: String(d.id), status: d.status ?? null, direction: d.direction ?? null, body: d.body ?? null, phone: d.raw_digits ?? null,
      phone_key: phoneKey(d.raw_digits), number_id: d.number?.id ?? null, user_id: d.user?.id ?? null, at: t ? new Date(t).toISOString() : ev === "message.status_updated" ? null : at };
    for (const k of Object.keys(row)) if (row[k] === null) delete row[k];           // a status update must not blank the text
    await save("aircall_messages", [row]);
  } else if (p.resource === "user" && d.id) {
    await save("aircall_status_log", [{ id: `${ev}-${d.id}-${p.timestamp}`, user_id: d.id, status: ev.split(".")[1], at }]);
  }
  return json({ ok: true });
}

// ---------- player link (signed-in admins only)
async function media(req: Request, body: any, s: Secrets) {
  const { data: u } = await sb.auth.getUser((req.headers.get("authorization") ?? "").replace(/^Bearer /i, ""));
  const email = u?.user?.email?.toLowerCase();
  const admins = email ? (await sb.from("admins").select("email")).data ?? [] : [];
  if (!email || !admins.some((a: any) => a.email.toLowerCase() === email)) return json({ error: "forbidden" }, 403);
  const kind = body.kind === "voicemail" ? "voicemail" : "recording", id = Number(body.call_id);
  if (!Number.isSafeInteger(id) || id <= 0) return json({ error: "bad call_id" }, 400);
  const { data: c } = await sb.from("aircall_calls").select("recording_path,voicemail_path").eq("id", id).maybeSingle();
  const path = (c as any)?.[kind + "_path"];
  if (path) {
    const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(path, 3600);
    if (!error) return json({ url: data.signedUrl });
  }
  const { call } = await aircall(s, `/v1/calls/${id}`);
  if (!call?.[kind]) return json({ error: "No audio for this call" }, 404);
  if (!body.download) return json({ url: call[kind] });
  const r = await fetch(call[kind]);   // not in our storage: pass the file through, the browser may not read Aircall's link directly
  if (!r.ok) return json({ error: `Aircall download ${r.status}` }, 502);
  return new Response(r.body, { headers: { ...CORS, "Content-Type": "application/octet-stream", "Cache-Control": "no-store" } });
}

async function sync(s: Secrets) {
  const now = new Date(), t0 = Date.now(), counts: Record<string, any> = {}, errors: string[] = [];
  const { data: run, error: re } = await sb.from("aircall_sync_runs").insert({}).select("id").single();
  if (re) throw new Error(re.message);
  const step = async (name: string, fn: () => Promise<number>) => {
    try { counts[name] = await fn(); } catch (e) { errors.push(`${name}: ${String((e as Error).message ?? e).slice(0, 200)}`); }
  };
  await step("users", () => syncPeople(s, now));
  // where we got to last time; after an outage the next run continues from there, so no gap is possible
  const { data: last } = await sb.from("aircall_sync_runs").select("synced_to").not("synced_to", "is", null).order("synced_to", { ascending: false }).limit(1).maybeSingle();
  const nightly = now.getUTCHours() === 10 && now.getUTCMinutes() < 10;   // 3 AM in BC: re-check 7 days
  let syncedTo: number | null = null;
  await step("calls", async () => {
    let from = last?.synced_to ? Math.min(now.getTime() - (nightly ? 7 * DAY : RECHECK), Date.parse(last.synced_to) - HOUR) : START, n = 0;
    from = Math.max(from, START);
    while (from < now.getTime() && Date.now() - t0 < 60_000) {
      const to = Math.min(from + 7 * DAY, now.getTime());
      n += await syncCalls(s, from, to);
      syncedTo = to; from = to;
    }
    return n;
  });
  await step("linked", async () => { const { data, error } = await sb.rpc("aircall_link_leads"); if (error) throw error; return data ?? 0; });
  if (now.getUTCMinutes() < 10) await step("webhook", () => checkWebhook(s));
  await step("audio", () => syncMedia(s, t0 + 100_000, counts));
  counts.ms = Date.now() - t0;
  await sb.from("aircall_sync_runs").update({ finished_at: new Date().toISOString(), ok: !errors.length, rows: counts, error: errors.join("\n") || null,
    synced_to: syncedTo ? new Date(Math.max(syncedTo, last?.synced_to ? Date.parse(last.synced_to) : 0)).toISOString() : null }).eq("id", run.id);
  return { ok: !errors.length, counts, errors };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  try {
    const body = await req.json().catch(() => ({})), s = await secrets();
    const action = new URL(req.url).searchParams.get("action") ?? body.action;
    if (action === "webhook") return await onWebhook(body, s);
    if (action === "media") return await media(req, body, s);
    if (!s.sync_key || req.headers.get("x-sync-key") !== s.sync_key) return json({ error: "forbidden" }, 403);
    if (action === "sync") return json(await sync(s));
    if (action === "setup") return json(await setup(s));
    return json({ error: "unknown action" }, 400);
  } catch (e) { console.error(e); return json({ error: String((e as Error).message ?? e).slice(0, 200) }, 500); }
});
