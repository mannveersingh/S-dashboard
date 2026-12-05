# AGENTS.md – Surrey Immigration staff dashboard

Live site: https://s-dashboard-ecru.vercel.app (Vercel, auto-deploys from `main` of this repo).
Owner: Mannveer Singh, CRM Administration (mannveer@surreyic.com).

**The daily emails are NOT built here any more.** They live in
https://github.com/mannveersingh/surrey-email-assets – read its `AGENTS.md` for the full system
(Claude.ai scheduled tasks + GitHub backup + daily copy to Mannveer). `workers/reports/` in this repo is the
old version, kept for reference only; its workflow is manual-only.

## Hard rules
Zoho CRM / People / Sign are read-only · never delete anything · no secrets in this public repo ·
tests only to mannveer@surreyic.com · tell Mannveer what you will write before writing.

## How data flows
1. **Supabase project `surrey-dashboard`** (`pjwuyoyaniobllmtulbh`). `pg_cron` job `zoho-sync-10min` calls the edge
   function `supabase/functions/zoho-sync` every 10 minutes. It copies Zoho → tables `leads, calls, notes, tasks,
   deals, staff, attendance, live_events` and the Zoho Mail **Sent** folder → `email_log` (kinds: staff_daily,
   reminder_3pm, branch, boss, preview, `copy` = copies to Mannveer). Each run is logged in `sync_runs`.
2. `.github/workflows/sync.yml` – hourly safety-net / backfill (Python, `workers/`).
3. `apps/web` – Next.js site reading Supabase (Emails tab hides `copy` unless that filter is chosen).
4. Zoho keys: Supabase table `app_secrets` (never in git). Shared email state: table `worker_state`.

## Gotchas
COQL needs nested brackets for 3+ conditions · Zoho Mail `sentDateInGMT` is IST – use `receivedTime` ·
BC time = UTC-7 all year · Supabase `sb_secret_` keys go in the `apikey` header only.
