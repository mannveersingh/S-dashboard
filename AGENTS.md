# AGENTS.md – Surrey Immigration staff dashboard

Live site: https://s-dashboard-ecru.vercel.app (Vercel project `s-dashboard`, team `mannveer-international`,
auto-deploys from `main` of this repo, root directory `apps/web`).
Owner: Mannveer Singh, CRM Administration (mannveer@surreyic.com). Last full update: 11 Dec 2026.

**The daily emails are NOT built here.** They live in https://github.com/mannveersingh/surrey-email-assets – read
its `AGENTS.md` for the full email system. **Since 11 Dec 2026 Mannveer has paused the Claude.ai email tasks: GitHub
Actions (started on time by this Supabase project's pg_cron `email-*` jobs) is the MAIN sender**, plus the daily copy to Mannveer.
The look of every email changes every Monday by itself (`surrey-email-assets/worker/src/themes.py`; weekly motto in `worker_state` → `email_theme.json`).
`workers/reports/` in this repo is the old version, kept for reference only; its workflow is manual-only.
The two repos share ONE Supabase project, and the **Targets** set in this dashboard drive the emails (see below).

## Hard rules
Zoho CRM / People / Sign data is read-only · never delete anything · no secrets in this repo (PRIVATE – GitHub secret scanning is not available on the free plan, so be careful) ·
tests only to mannveer@surreyic.com · tell Mannveer what you will write before writing.

## How data flows
1. **Supabase project `surrey-dashboard`** (`pjwuyoyaniobllmtulbh`, Mumbai). `pg_cron` job `zoho-sync-10min` calls the
   edge function `supabase/functions/zoho-sync` every 10 minutes. It copies Zoho → tables `leads, calls, notes, tasks,
   deals, staff, attendance, live_events` and the Zoho Mail **Sent** folder → `email_log` (kinds: staff_daily,
   `target` = separate "Retainment Target Result" email (11 Dec 2026), reminder_3pm, branch, boss, preview,
   `copy` = copies / [TEST] / [DRAFT – NOT SENT] emails that went only to Mannveer). Each run is logged in `sync_runs`
   (dashboard page **Sync status**). If someone says "the data is not updated", check `sync_runs` first.
2. `.github/workflows/sync.yml` – hourly safety-net / backfill (Python, `workers/`). GitHub starts these runs late or
   skips them – that is fine, the real sync is the pg_cron job above.
3. `apps/web` – Next.js site reading Supabase with the publishable key; every table is admin-only (RLS `is_admin()`).
4. Zoho keys: Supabase table `app_secrets` (never in git). Shared email state: table `worker_state`.
5. The same Supabase project starts the email workflows of `surrey-email-assets` on time (pg_cron → GitHub API, jobs
   `email-*`, token `app_secrets.github_dispatch_token`, expires 10 Dec 2027). See that repo's AGENTS.md §3b–3c.

## Targets tab (`/targets`) → emails
Mannveer sets retainment targets here; the email worker reads them on every run (`surrey-email-assets/worker/src/targets.py`).
- Table `targets` (migration `supabase/migrations/0005_targets.sql`):
  - `kind='monthly'` – personal monthly target from `start_date` (1st of a month) until changed (`end_date` empty).
    People without one get (branch target − personal targets in the branch) ÷ other counselors, rounded up (OTC: none).
  - `kind='deadline'` – "retain N between `start_date` and `end_date`". Shown at the top of the person's 9:30 email from
    the start date until the deadline (with the warning line); the boss report lists who missed it the next working day.
- Branch monthly targets: `branches.monthly_target` (ludhiana, karnal, surrey = `surrey_canada` in the email repo).
- Retained = deals with `initial_payment='Yes'`, counted on `date_confirmation`, by `counselor_owner_id`.
- RLS: admins read/write `targets`; admins may update `branches`. `updated_by` = who saved it.

**Warning badges** (`staff.warning_level`) follow the email system automatically: trigger `worker_state_warning_levels`
(migration 0006) copies levels from `worker_state` 'strike_log.json' whenever the emails save it. Never edit them by hand.

## Sign-in (who can open the dashboard)
Only emails in table **`admins`** (Mannveer, Boota Sir .ca/.com, Gurjot Sir, Preet Sidhu). Adding a person = one row in
`admins`; their login is created automatically the first time they use Zoho or an email code. Everyone in `admins` sees
everything. Three ways in (`apps/web/app/login`):
1. **Sign in with Zoho** – `app/api/zoho-login` (+ `/callback`): OpenID Connect with a separate Zoho client
   "Surrey dashboard login" (api-console.zoho.in, Server-based, redirect `…/api/zoho-login/callback`). Checks the ID token
   (aud, iss, exp), allows only `admins`, then signs in with a one-time Supabase token in the URL #fragment.
2. **Email code** – `app/api/login-code`: 6-digit code + one-click button sent from mannveer@surreyic.com through Zoho Mail
   (Supabase's own free mailer is not used: ~2 emails/hour and it does not reach Zoho inboxes).
3. **Password** – Supabase password (Supabase → Authentication, or SQL `update auth.users set encrypted_password = crypt('…', gen_salt('bf')) where email = '…'`).
People stay signed in on a device until they press Sign out. Server code shared in `apps/web/lib/serverAuth.ts`.
**Vercel env vars (Production, type Secret):** `SUPABASE_SERVICE_ROLE_KEY` (Supabase secret key), `ZOHO_LOGIN_CLIENT_ID`,
`ZOHO_LOGIN_CLIENT_SECRET`. Optional `SITE_URL` if the domain changes (then also change the Zoho redirect URI).

## Full Zoho copy (Mannveer, 23 Dec 2026 – migration 0012)
The dashboard copies **everything the daily emails read from Zoho** (still READ-ONLY on Zoho), in both `zoho-sync` (every 10 min)
and `workers/sync/sync.py` (GitHub backup/backfill) – always change both:
- Leads + `lead_type`, `office_location` · Calls + `description`, `who_id` · Notes + `note_content` · Tasks + `who_id` ·
  Deals + `contact_id`, `group_code`, `initial_payment_request`, `reason_of_loss`, `noc_balance`, `second_payment_date`.
- New tables `contacts` (client phones) and `meetings` (Zoho Events); `sign_requests` filled hourly.
- **Staff = Zoho users `AllUsers`**: deactivated people get `status` 'disabled' / 'deleted' (before, they stayed 'active').
- **Former staff keep counting for their branch**: the website loads everyone (`useDash().everyone` / `shownAll`); branch and
  overview TOTALS use everyone, people lists / rankings use active staff only. Same rule as the emails (surrey-email-assets runbook 3b).
Backfill a new field: Actions → Zoho sync → Run workflow, `backfill` = start date (`modules` / `window_days` optional).

## Aircall copy (24 Dec 2026 – migrations 0013 + 0014, function `aircall-sync`, page `/aircall`)
Separate from the Zoho sync: own tables `aircall_*`, own log `aircall_sync_runs`, own pg_cron job `aircall-sync-10min` (minutes 5, 15, 25 …).
- **Never add `aircall_calls` to `calls` totals**: Aircall already logs the same calls in Zoho, they would count twice.
- Data from 1 Dec 2026. Each run re-reads 48 h (7 days at 3 AM BC); after an outage it continues from the last good `synced_to`.
- Aircall's call list does not say whose phone rang on a missed call. That comes from the webhook (`aircall_call_events`), so per-person
  "rang, not answered", SMS and the availability log exist only from go-live.
- Audio: private Storage bucket `aircall`, no policies; only the function gives links, to `admins`. Copying stops at 800 MB (free plan = 1 GB), then audio plays from Aircall.
- Deploy with **Verify JWT off** (the function checks the sync key / webhook token / admin login itself).
- Keys in `app_secrets`: `aircall_api_id`, `aircall_api_token`; `aircall_webhook_id/_token` are written by action `setup`.
- Order: 0013 → deploy function → keys → actions `setup` and `sync` once → 0014 → push the website.

## Roles → team / office / in scope
Table `teams` maps each Zoho role name to a dashboard team + office (office Canada → branch `surrey`, Pacific time); a role
missing there shows as team "Other" in India/Ludhiana. `in_scope` (Targets tab, AI chat) = `IN_SCOPE_ROLES` in
`supabase/functions/zoho-sync/index.ts` **and** `workers/sync/sync.py` – change both, then redeploy `zoho-sync`.
23 Dec 2026 (Mannveer): **Sales and Filings Coordinator** (Canada: Gurinder Singh, Pooja Sharma) added – team Counselor,
office Canada, in scope (migration 0011), same as in the daily emails.

## Gotchas
**Attendance times (24 Dec 2026):** Zoho People sends India time for everyone and table `attendance` keeps it that way. The website shows
Canada staff in Surrey time and works out late / left early itself (`apps/web/lib/attendance.ts`); Zoho's `late_in` / `early_out` are 1 hour
off for Canada. The AI chat still reads the raw India times.
**Converted leads:** Zoho's normal Leads query hides leads that were converted to a deal. `zoho-sync` therefore also
copies converted leads by `Converted_Date_Time` (last 2 days every run; backfill with body `{"converted_from":"YYYY-MM-DD"}`).
Deleted Zoho records are NOT removed from Supabase (the sync only adds/updates). Events (meetings), Contacts and
Zoho Sign are not synced.

COQL needs nested brackets for 3+ conditions · Zoho Mail `sentDateInGMT` is IST – use `receivedTime` ·
BC time = UTC-7 all year · Supabase `sb_secret_` keys go in the `apikey` header only · the Supabase SQL editor warns
"destructive" for `drop policy if exists` – expected in our migrations.

## Build / check
`cd apps/web && npm ci && npx next build` must pass before pushing (Vercel deploys `main` automatically).
New SQL goes in `supabase/migrations/000N_*.sql` and is run once in the Supabase SQL editor.
