# Setup – step by step

Supabase project: **surrey-dashboard** (`pjwuyoyaniobllmtulbh`, Mumbai). Tables, security and the webhook function are already created.

## 1. GitHub secrets (repo → Settings → Secrets and variables → Actions → New secret)
| Name | Where to get it |
|---|---|
| `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, `ZOHO_GRANT_CODE` | api-console.zoho.in → Self Client → Generate Code (10 min; the first sync swaps it for a permanent refresh token saved in the database). Scopes: `ZohoCRM.coql.READ,ZohoCRM.modules.READ,ZohoCRM.users.READ,ZohoPeople.attendance.READ,ZohoSign.documents.READ,ZohoMail.messages.CREATE,ZohoMail.messages.READ` (Mail READ lets the sync copy sent report emails into the Emails tab) |
| `SUPABASE_SERVICE_ROLE_KEY` | supabase.com → project surrey-dashboard → Project Settings → API Keys → `service_role` (secret). Never put this in the website. |
| `KIRO_API_KEY` | kiro.dev → a NEW key (the old one was pasted in chat – delete it) |

## 2. First data fill
GitHub → Actions → **Zoho sync** → Run workflow → backfill `2026-10-01`. Takes a few minutes. After that it runs by itself every 15 minutes.

## 3. Website on Vercel
1. vercel.com → Add New → Project → import `mannveersingh/S-dashboard`.
2. **Root Directory: `apps/web`**. Framework: Next.js. Deploy.
3. (Optional) Environment variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` – values in `apps/web/.env.example` (already built in as defaults).

## 4. Login links
Supabase → Authentication → URL Configuration:
- Site URL = your Vercel link (e.g. `https://s-dashboard.vercel.app`)
- Redirect URLs: add the same link.
- Authentication → Sign In / Providers → Email: you may turn **off** "Allow new users to sign up" after the bosses have logged in once.

Who can log in = table `admins` (Mannveer, Boota Sir (.ca and .com), Gurjot Sir, Preet Sidhu). Add/remove rows to change.

**Email code (no password)** – the login page's default. `/api/login-code` sends a 6-digit code from mannveer@surreyic.com
through Zoho Mail (Supabase's own free mailer is ~2 emails/hour and does not reach Zoho inboxes, so it is not used).
The email's button signs in by itself. Only emails in `admins` get a code; someone in `admins` with no login yet gets one
created automatically, so **adding a person = one row in `admins`** (no password needed). People stay signed in on a device
until they press Sign out. Needs Vercel → Project → Settings → Environment Variables → `SUPABASE_SERVICE_ROLE_KEY`
(the same secret key as GitHub; server only – never with a `NEXT_PUBLIC_` name), then Redeploy.

**Sign in with Zoho** – one click when the person is already signed in to Zoho (`/api/zoho-login`, OpenID Connect).
Only Zoho emails in `admins` get in. One-time setup:
1. api-console.zoho.in → Add Client → **Server-based Applications** → name `Surrey dashboard login`,
   homepage `https://s-dashboard-ecru.vercel.app`, redirect URI `https://s-dashboard-ecru.vercel.app/api/zoho-login/callback`.
   (A separate client – do not touch the Self Client used by the sync and the email worker.)
2. Vercel env vars `ZOHO_LOGIN_CLIENT_ID` and `ZOHO_LOGIN_CLIENT_SECRET` (plus `SUPABASE_SERVICE_ROLE_KEY` above), then Redeploy.
If the Vercel link changes, change the redirect URI in Zoho and set Vercel env var `SITE_URL`.

## 5. Instant updates (webhook)
1. Supabase → Edge Functions → Secrets: add `WEBHOOK_SECRET` (any long random text), `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, `ZOHO_REFRESH_TOKEN`.
2. In Zoho CRM, a workflow rule per module (Leads, Calls, Tasks, Notes*, Deals) "on create or edit" → Webhook → POST
   `https://pjwuyoyaniobllmtulbh.supabase.co/functions/v1/zoho-webhook?key=<WEBHOOK_SECRET>&module=Leads&id=${Leads.Lead Id}`
   (*Notes can't trigger workflows in Zoho; they arrive with the 15-minute sync.)
   This step **changes Zoho settings**, so Claude only does it after Mannveer says yes.

## 6. Email reports from GitHub (later)
`reports.yml` is manual-only so emails are not sent twice. To move from Claude.ai to GitHub: uncomment its schedule, set repo variable `TEST_MODE=0` when ready, and pause the Claude.ai scheduled tasks.

## 7. Surrey AI (free)
Supabase → Edge Functions → Secrets → add `GEMINI_API_KEY` (free key from https://aistudio.google.com/apikey).
Optional other free providers (OpenAI-compatible): set `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`
(e.g. Groq: `https://api.groq.com/openai/v1`, model `llama-3.3-70b-versatile`).
The AI only gets READ-ONLY access through `ai_query` (role `ai_reader`; no secrets, no admin list, no writes).
Optional backup AI (recommended, free & very fast): add `GROQ_API_KEY` (free at https://console.groq.com/keys).
The AI tries Gemini first and switches to Groq automatically when Google is busy. `AI_MODEL` picks the first Gemini model.

## 8. Sync schedule (how data stays fresh)
- Main: every 10 minutes inside Supabase — `pg_cron` job `zoho-sync-10min` calls the `zoho-sync` edge function
  (leads, calls, tasks, notes, deals, open calls, first-contact times, attendance for the last 3 days; staff list hourly).
- Backup: GitHub Action "Zoho sync" hourly (GitHub schedules can be late — that's why the main job lives in Supabase).
- Attendance backfill: `select net.http_post(url := '…/functions/v1/zoho-sync?key=' || (select value from app_secrets where name='sync_key'), body := '{"attendance_from":"2026-10-01"}'::jsonb);`
- Calls: "logged" = every call Zoho counts (except missed/cancelled/scheduled); "connected" = calls with talk time.
