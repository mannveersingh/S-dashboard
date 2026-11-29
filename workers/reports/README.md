# Surrey Immigration – CRM daily reports (GitHub Actions + Windows + Kiro)

Sends the daily staff emails, branch manager reports, 3 PM reminders and the 7 AM warning preview
**without using Claude Pro**. Python does the data, rules and sending; Kiro (Claude) writes the personal text.

> **TEST MODE is ON.** Every email goes only to mannveer@surreyic.com with "[TEST]" in the subject.
> The Claude.ai scheduled tasks keep running as normal until Mannveer decides to switch.

## What runs when (Mon–Sat)
| Job | Windows PC (main) | GitHub (backup, +15 min) |
|---|---|---|
| India warning preview → Mannveer | 7:00 AM IST | 7:15 AM IST |
| India staff + Ratika + Karnal | 9:30 AM IST | 9:45 AM IST |
| India 3 PM reminders | 3:00 PM IST | 3:15 PM IST |
| Canada staff + Jasmine | 9:30 AM PT | 9:45 AM PT |
| Canada 3 PM reminders | 3:00 PM PT | 3:15 PM PT |
No double emails: every sent email is recorded in `state/sent_log.json`; the second runner skips it.
(The boss report still runs from Claude.ai for now.)

## One-time setup
### 1. Zoho API keys (read-only + mail send)
1. Open https://api-console.zoho.in → **Add Client → Self Client → Create**.
2. **Generate Code** tab, scope (copy exactly):
   `ZohoCRM.coql.READ,ZohoCRM.modules.READ,ZohoCRM.users.READ,ZohoPeople.attendance.READ,ZohoSign.documents.READ,ZohoMail.messages.CREATE`
   Time: 10 minutes → Create → copy the code.
3. Swap the code for a refresh token (any terminal):
   `curl -X POST "https://accounts.zoho.in/oauth/v2/token?grant_type=authorization_code&client_id=ID&client_secret=SECRET&code=CODE"`
   Copy `refresh_token`.

### 2. Kiro API key
Kiro portal → account settings → **API keys** → create (Kiro Pro supports it).

### 3. GitHub secrets
Repo → Settings → Secrets and variables → Actions → **New repository secret**:
`ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, `ZOHO_REFRESH_TOKEN`, `KIRO_API_KEY`.
Variables tab → `TEST_MODE` = `1` (change to `0` to go live).

### 4. Windows PC (optional main runner)
1. Install Python 3.12 and Git; `git clone` this repo; `pip install -r requirements.txt`.
2. Install Kiro CLI for Windows.
3. Store keys once: `setx ZOHO_CLIENT_ID "..."` (and the other three).
4. Task Scheduler → 5 tasks, Mon–Sat, action:
   `powershell -ExecutionPolicy Bypass -File C:\path\surrey-crm-reports\windows\run_report.ps1 staff india`
   (preview india 7:00 · staff india 9:30 · reminder india 15:00 · staff canada 23:00 IST* · reminder canada 04:30 IST*)
   *Canada times shift by 1 hour when Canada changes clocks.

## Test it
GitHub → Actions → **Surrey CRM reports → Run workflow** → mode `preview`, dry `true` → download the **emails** artifact.
Then run with dry `false` (still TEST MODE → only Mannveer gets it).

## Files
- `config/settings.yaml` – all settings and rules (grace, relief, holidays, occasions, targets).
- `src/run.py` – main runner · `src/data.py` – Zoho data · `src/rules.py` – warnings · `src/writer.py` – Kiro text.
- `src/email_engine*.py` – the same email designs as today.
- `state/` – strike levels, 3 PM log, sent log (updated by each run).
- `RULES.md` – the full rule book (same as the Claude.ai runbook).

## Changing anything
Ask Claude: "change X in surrey-crm-reports". Claude edits the code/config and pushes; the next run uses it.
