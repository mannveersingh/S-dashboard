# Surrey Immigration – Team Dashboard (S-dashboard)

A live website for the bosses. It shows who performs best, how many leads each person got (daily, weekly, monthly), calls, scheduled calls, tasks, notes, deals, retained clients, attendance and real working time in Zoho. You can view it branch-wise (Ludhiana, Karnal, Surrey) and role-wise (Counselor, Branch Manager, Marketing, Filing Head, Filing Team, Accounts, Front Desk). Every report email sent is saved and can be opened here.

This repo is the base for the bigger plan (CRM, client chat, staff portal, immigration website). See `docs/ROADMAP.md`.

## How it works (simple)

```
Zoho CRM / People / Sign ──(read only)──►  Sync  ──►  Supabase database  ──►  Website (Vercel)
        │                                   ▲                                   ▲
        └── webhook (instant, seconds) ─────┘          live updates ────────────┘
Supabase pg_cron: sync every 10 min (GitHub Action = hourly safety net). Emails: repo surrey-email-assets.
```

| Folder | What it is |
|---|---|
| `apps/web` | The website (Next.js). Login = `admins` only: Sign in with Zoho, email code or password. **Targets** tab = targets used by the staff emails. |
| `supabase/migrations` | Database tables + the maths (scores, 24h contact, active time). |
| `supabase/functions/zoho-webhook` | Instant receiver: Zoho calls it when a lead/call/task/note/deal changes. |
| `supabase/functions/zoho-sync` | The real sync: Zoho → database every 10 minutes (pg_cron). |
| `workers/sync` | Hourly safety-net copy of Zoho → database (GitHub Action `Zoho sync`). |
| `workers/reports` | OLD email engine, reference only. The live emails are in repo `surrey-email-assets`. |
| `.github/workflows` | `sync.yml` (hourly safety net), `reports.yml` (manual only, old engine). |

**Zoho data is never changed by this code.** Sync and webhook only read. The only emails sent from here are sign-in codes (Zoho Mail). For AI agents: read `AGENTS.md`.

## Numbers used on the site
- **Leads received** = leads now owned by the person, created in the period.
- **Contacted within 24h** = first call (not cancelled) or note on the lead within 24 hours of creation.
- **Calls** are counted by call **owner** (Aircall logs calls as created by the integration user).
- **Active in CRM** = Zoho actions joined when less than 15 minutes apart (+5 min per session). It's real CRM work, not login time.
- **Score**: +3 lead contacted ≤24h, +20 retained, +5 deal, +2 task done, +1 call, +1 note, −3 lead never contacted, −1 per overdue task/call.
- Canada staff are counted in Canada time; India staff in India time.

## One-time setup
See `docs/SETUP.md`.
