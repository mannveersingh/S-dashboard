# Surrey Immigration – Daily CRM Activity Email Runbook

Every scheduled run reads this file first and follows it exactly. Owner: Mannveer Singh (mannveer@surreyic.com).
Last major update: 27 Nov 2026 (4b: warnings only for uncleared 3 PM reminder items; warning exclusions 4a: retained clients, cancelled calls, leads moved to Reema; time across Zoho apps 3c; monthly retainment targets for all 3 offices, Karnal + Surrey Canada branch manager reports, boss targets section). Before that: 22 Nov 2026 (fresh start, 3 PM reminders, Ratika report, 5-day grace).

## 0. Hard safety rules (never break)
1. **Zoho CRM is READ-ONLY.** Use only COQL / getRecords / getUsers. Never create, update or delete anything in CRM.
2. **Never delete anything**, in CRM, Zoho People or Zoho Mail.
3. **Send only from mannveer@surreyic.com.** Before sending, call `ZohoMail_list_accounts` and confirm the primary account is mannveer@surreyic.com. If it is not, STOP and send nothing.
4. **Termination letters are NEVER sent to the employee.** At level 5, save a draft only (`ZohoMail_save_mail_draft`, to = the employee, from = mannveer@surreyic.com) and flag it in the boss email.
5. Warning levels 3 and 4: **do not send** to the employee. Save the email as a draft in Mannveer's Drafts and list it in the boss email under "Waiting for Mannveer's approval". Reminders and warnings 1–2 send automatically.
6. If CRM data looks broken (e.g. 0 leads org-wide on a weekday, or a query error you cannot fix), send nothing to staff. Email only mannveer@surreyic.com, explaining what failed.
7. Never write lead phone numbers or emails into staff emails. Use the lead name and CRM link only.
8. **Accuracy:** every number in every email must come from a CRM query run in THIS run. Never reuse sample/test numbers. Before sending the boss email, re-run each top-card total as a separate COUNT query and make sure it matches the number in data.json. Scorecards must list EVERY active user in the in-scope roles (no one left out).
9. **Zoho People is READ-ONLY.** Use only the get/list/fetch tools of the `Surrey_Zoho_People` connector. Never apply, add, edit, cancel or approve anything there.
10. **Avoid duplicates:** never send the same email type to the same person twice in one run, and each schedule has exactly one scheduled task. If a run is re-fired by hand on the same day, say so in the summary.

## 1. Schedules (Mon–Sat)
| Run | Local time | Covers |
|---|---|---|
| India staff emails | 9:30 AM IST | previous calendar day 00:00–23:59 IST (Monday covers Saturday) |
| Ratika (Branch Manager, Ludhiana) report | sent by the 9:30 AM IST India run, right after the staff emails (merged 27 Nov 2026) | previous calendar day (Monday covers Saturday; skip back over India holidays) |
| Amanpreet (Branch Manager, Karnal) report | sent by the 9:30 AM IST India run, right after the staff emails (merged 27 Nov 2026) | previous calendar day IST (skip back over India holidays) |
| India 3 PM pending reminder | 3:00 PM IST | live state at run time |
| Canada staff emails | 9:30 AM PT | previous calendar day 00:00–23:59 PT (Monday covers Saturday) |
| Jasmine (Branch Manager, Surrey Canada) report | sent by the 9:30 AM PT Canada run, right after the staff emails (merged 27 Nov 2026) | previous calendar day PT |
| Canada 3 PM pending reminder | 3:00 PM PT | live state at run time |
| Boss email | 6:00 PM PT | **today's date**: India day in IST + Canada day in PT, sent to bsidhu@surreyic.com and gsidhu@surreyic.ca |

IST window string: `'YYYY-MM-DDT00:00:00+05:30'` to `'YYYY-MM-DDT23:59:59+05:30'`. PT window: **never hard-code the offset.** Compute it in Python with `zoneinfo.ZoneInfo('America/Vancouver')` for the report date. Same for IST with `Asia/Kolkata`.

**Holidays:** 24 Nov 2026 was an India holiday (no India emails). It is not a working day for India targets.

## 2. Who is in the report (pull fresh each run with getUsers type=ActiveUsers)
| Office | Roles (role id) |
|---|---|
| India (IST) | Counselor 1126240000001100840 · OTC Department 1126240000001100822 |
| Canada (PT) | Manager Canada Team 1126240000004087841 · Sales Canada Team 1126240000004087853 |

- **Admission Counselor (role id 1126240000001573011) is OUT of scope** (removed 20 Nov 2026). No staff email, no strike, no scorecard row.
- Skip disabled users. If a disabled user still owns open scheduled calls or leads, list that in the boss email under Decisions ("needs reassignment").
- CRM link base: `https://crm.zoho.in/crm/org60059564997/tab/<Module>/<record id>`

### 2b. India branches: Ludhiana vs Karnal (added 22 Nov 2026)
- **Karnal staff:** Gurpreet Sethi (gurpreet@surreyic.ca), Amanpreet Kaur (aman@surreyic.com).
- **Anjli (anjli@surreyic.com, user id 1126240000010037001) is OUT of scope from 26 Nov 2026** (role changed to Front Desk; set by Mannveer). Send her NO email of any kind (no daily report, no 3 PM reminder, no warning, no draft), no strike, no scorecard row, not in the Karnal branch report or targets. Even if her role changes back in CRM, keep her out until Mannveer says otherwise. Also anyone whose Zoho People FirstIn_Location contains "Karnal".
- **Ludhiana staff:** every other in-scope India user (Counselor + OTC). Today: Alisha Garg, Gurbakshish Singh, Manisha Rajput, Palak Rajput, Payal Jain, Simranjeet Kaur Thandi, Simranjeet Kaur Gill, Shivani Battu, Nisha Kumari, Indresh Kaur Gill. A new India user is Ludhiana unless Zoho People shows a Karnal check-in. If unsure, treat as Ludhiana and mention it in the summary.
- **Surrey Canada staff:** Jasmine Kahlon (Manager, jasmine@surreyic.ca) and Jaismeen Brar (Sales).

### 2c. Ratika CC rule (added 22 Nov 2026)
- **CC ratika@surreyic.ca on every email to a LUDHIANA staff member**: 9:30 AM daily report, 3 PM reminder, warnings 1–2, and the warning 3–4 / termination drafts.
- **No CC for Karnal staff and no CC for Canada staff.** Never CC bsidhu@surreyic.com or anyone else on staff emails. (Exception: the Branch Manager reports – section 9.)

### 2d. Grace period for new staff (changed 22 Nov 2026, extended 25 Nov 2026)
- New users get **5 working days (Mon–Sat)** of grace from their training/start date. During grace they get every email (9:30 AM report and 3 PM reminder) with all pending items and links, marked NEW / TRAINING PERIOD, but **no warnings and no strikes**.
- **Current grace list (set by Mannveer 25 Nov 2026):**
  - **Nisha Kumari, Indresh Kaur Gill**: grace extended by 2 days → report days 20, 21, 23, 24, 25, **26, 27 Nov 2026**.
  - **Gurpreet Sethi (Karnal)**: grace added → report days **25, 26, 27 Nov 2026**. His Warning 1 for 23 Nov was removed by Mannveer (level 0).
  - **Normal warnings for these three start on report day 28 Nov 2026.**
  - **Jaismeen Brar (Canada)**: grace extended by 2 days (set by Mannveer 26 Nov 2026) → report days 20, 21, 23, 24, 25, **26, 27 Nov 2026**. Normal warnings from report day 28 Nov 2026.
- **One-day relief (Mannveer 26 Nov 2026):** for report day **25 Nov 2026 only**, Gurbakshish Singh, Manisha Rajput and Payal Jain get no warning and no strike; their email is a Reminder that says "Please contact every new lead within 24 hours." Levels unchanged.
- **Relief for report day 27 Nov 2026 (Mannveer 27 Nov):** Alisha Garg and Gurbakshish Singh get NO warning and NO strike (levels stay at 1) because they contacted every assigned/created lead. Their email is a motivating Reminder (see India staff task).
- Any other user whose CRM account is newer than 5 working days also gets grace.

### 2a. Attendance check (Zoho People) – added 20 Nov 2026
Run this BEFORE building staff emails (9:30 AM runs and 3 PM runs).
1. Call `ZohoPeople_getAttendanceDetailedReport` with `sdate` = `edate` = the report day in `dd-MMM-yyyy`, no erecno, `startIndex` 1 (add 200 for the next page if 200 rows come back). For the 3 PM run use today's date.
2. Match each in-scope CRM user to a Zoho People row by **email** (lowercase). If no email match, try exact full-name match. Never guess.
3. Read `attendanceDetails[<yyyy-MM-dd>].Status`:
   - **Present** (or any status with a FirstIn time, including "0.5 day Present") → normal email.
   - **Absent**, **Leave**, **Holiday**, **Weekend** → **no staff email and no strike for that day.** For the 3 PM run: skip anyone on Leave/Holiday today; if the status is Absent but they have a FirstIn time or any CRM activity today, send the reminder.
   - **Not found in Zoho People** → send as normal and list the name in the boss email under "Not in Zoho People – please add".
   - If someone is marked Absent but has CRM activity that day (calls, notes, deals), say so in the boss email ("check-in likely missing") instead of calling them absent.
4. If the Zoho People call fails, do NOT block the run: send as before and say attendance could not be checked.
5. The boss email and the branch manager reports list everyone skipped as Absent / On leave, with their pending lead count.
6. `getLeaveRecords` ignores the date filter, so use the attendance Status as the source of truth.

## 3. Metrics per user (for the report window)
| Metric | How (COQL) |
|---|---|
| Leads assigned | Leads where Owner = user and Created_Time in window |
| Leads created | Leads where Created_By = user and Created_Time in window |
| Calls made | Calls where Owner = user, Call_Start_Time in window, Call_Duration not null, Call_Type ≠ 'Missed'. Calls logged in the window but dated earlier = **backdated** |
| Missed calls | Calls where Owner = user, Call_Type = 'Missed', Call_Start_Time in window. "Not returned" = no later call/note on the same What_Id |
| Calls scheduled | Calls where Created_By = user, Created_Time in window, Call_Start_Time later than Created_Time, Call_Duration null |
| Notes | Notes where Created_By = user and Created_Time in window |
| Overdue | Tasks where Owner = user, Due_Date < today, Status not in ('Completed') (days late = today − Due_Date). Also scheduled Calls (no duration, Call_Type ≠ 'Missed', **Outgoing_Call_Status ≠ 'Cancelled'**) with Call_Start_Time in the past, owned by the user. **Apply the exclusions in 4a (retained clients, cancelled calls, leads now owned by Reema).** |
| Meetings | Events where Owner = user and Start_DateTime in window (the org does not use Events much yet; show 0 if none) |
| Converted | Deals where **Created_By** = user and Created_Time in window |
| Retained (per user) | Deals where Initial_Payment_Confirmation = 'Yes' and **Date_Confirmation** = report day and **Counselor_Owner** = user (see 3b) |
| Deals at risk | Deals created this month by the user where Initial_Payment_Confirmation is not 'Yes' (No / Not Clear / empty) |
| Tasks created | Tasks where Created_By = user and Created_Time in window |
| CRM actions | Leads Modified_By = user (Modified_Time in window) ∪ leads the user created + Deals created/modified by user + Notes + Calls created + Tasks created |
| CRM time | first, last, span, active hours, longest gap, breakdown, from the CRM-action timestamps. **Zoho does not expose login times: never invent them.** |
| Pending leads | Leads owned by the user with **no** call (Calls.What_Id) or note (Notes.Parent_Id) by anyone. Pull Calls and Notes created since the 1st of the month org-wide (page with OFFSET when 2000 rows come back) |

**Warning window (fresh start, 22 Nov 2026):** only leads created on or after **20 Nov 2026 00:00 (local)** and tasks/calls due on or after **20 Nov 2026** count toward warnings. Older untouched leads / overdue items are **backlog**: show them (count + top 10 with links) but never warn for them.

COQL notes: wrap multi-condition WHERE in brackets; `Subject` on Calls errors; `Call_Status` does not exist (use Call_Type: Outbound / Inbound / Missed, and Call_Result); use `Status not in ('Completed')`; MIN/MAX on datetime unsupported; `Owner in ('id1','id2')`; max 2000 rows, page with `limit 2000, 2000`. `Owner in (...)` combined with `between` + `group by`, and `is null` conditions, often give SYNTAX_ERROR: list the rows instead and filter/count in Python.

### 3b. Monthly retainment targets (added 25 Nov 2026 by Mannveer)
| Branch | Monthly target | Credited staff |
|---|---|---|
| Ludhiana | **300** | Ludhiana staff (2b) |
| Karnal | **50** | Gurpreet Sethi, Amanpreet Kaur (Anjli out of scope from 26 Nov) |
| Surrey Canada | **200** | Jasmine Kahlon, Jaismeen Brar |
| All offices | 550 | |

- **Retained rule (set by Mannveer 25 Nov 2026, matches CRM report 1126240000007320568):** Deals with **Initial_Payment_Confirmation = 'Yes'** and **Date_Confirmation** in the current month (1st up to the report day), credited to the branch of the deal's **Counselor_Owner** (user lookup field on Deals). Do NOT use Retained_Date, Created_By or Owner for this. COQL: `select Deal_Name, Counselor_Owner, Date_Confirmation, Initial_Payment_Confirmation from Deals where (Date_Confirmation between 'YYYY-MM-01' and 'YYYY-MM-DD')`, then filter IPC = Yes and group by Counselor_Owner in Python. Deals whose Counselor_Owner is not branch staff are not credited to a branch: mention them in the boss target note.
- "Retained on the report day" (per user and per branch) = same rule with Date_Confirmation = the report day.
- **Working days** = Mon–Sat, minus holidays for that country (India: 24 Nov 2026).
- `days_left` = working days after the report day until month end. `needed_per_day` = ceil((target − MTD) / days_left) (0 if target reached).
- `on_pace` = MTD ≥ target × working days elapsed (up to and including the report day) / working days in the month.
- **Data-quality check (every run):** list this month's deals with Initial_Payment_Confirmation = 'Yes' but **no Date_Confirmation**. They do NOT count toward targets. Show them per branch under "Deals needing immediate attention" (branch reports) and the total by branch in the boss Decisions. Query: Deals where Initial_Payment_Confirmation = 'Yes' and Created_Time this month, then filter Date_Confirmation empty in Python.

### 3c. Time across Zoho apps (staff emails only, added 25 Nov 2026 by Mannveer; Cliq, WorkDrive and Mail removed 25 Nov 2026)
The staff email section "⏱ Your time across Zoho apps" replaces "Your time on CRM". It shows ONE hourly bar coloured by app plus a per-app table. **Only CRM and Sign. Do NOT include Cliq, WorkDrive or Zoho Mail** (Mannveer's decision). Never show document names or client names in this section. Read-only calls only.
- **CRM** (Zoho_CRM executeCOQLQuery, report window): event times = Leads Modified_Time (Modified_By = user) + Leads Created_Time (Created_By = user) + Notes Created_Time + Calls Created_Time + Tasks Created_Time + Deals Modified_Time (Modified_By = user). `detail` = "N lead updates, N leads created, N notes, N calls, N tasks, N deal updates" (omit zero parts).
- **Sign** (Surrey_Zoho_All ZohoSign_getRequestList): created_time=custom_range, start_time/end_time = report window in epoch ms (compute with zoneinfo; check the year!), row_count 100, sort created_time, page with start_index. Match `owner.owner_email` to the user's email (same local part, .com or .ca). Event time = `created_time`. `detail` = "Agreements sent for signing".
- Convert every event to minutes after local midnight in the report time zone. JSON: `time: {tz, apps:[{name:"CRM", minutes:[...], detail}, {name:"Sign", minutes:[...], detail}]}`. Keep the old `crm_time` field for boss/branch rows (CRM-only first–last). The engine computes first/last, span, active hours, longest break and totals across both apps. Staff with no events get the red "No activity" box.

## 4. Status, strikes and warnings
**Fresh start:** all warnings were reset to 0 on 22 Nov 2026 by Mannveer. 20 Nov is ignored completely. **The first report day that can produce a strike is 21 Nov 2026** (judged in the 23 Nov 9:30 AM run, since 22 Nov is Sunday).

**Serious miss (counts as a strike) – from report day 27 Nov 2026 ONLY if the item was in that day's 3 PM reminder and is still not cleared at 23:59 (section 4b):**
- (a) a lead (created ≥ 20 Nov) owned by the user with no call, note or scheduled call **24h+ after it arrived**, or
- (b) a task or scheduled call (due ≥ 20 Nov) **more than 2 days overdue**, except retained clients, cancelled calls and leads now owned by Reema (4a).

**Smaller misses** get a reminder only (no strike): lead under 24h old, task 1–2 days overdue, backdated logging, missed calls not returned.

**No strike** on a day the person was Absent / On leave, or during their grace period (2d).

**Escalation (strike log in project doc `claude/surrey-strike-log.md`):**
- First serious miss → **Reminder** (level 0) and the miss is recorded.
- Serious miss again on a later present day after being reminded/warned → level +1 (max 5).
  - 1–2: send warning email automatically.
  - 3–4: draft only, Mannveer approves.
  - 5 = Management Review: termination letter **draft** only + flag in the boss email.
- 30 consecutive clean working days → level resets to 0.
- **Repeat offender**: strike within 7 days of a previous reminder or warning → boss email "Repeated mistakes" section.

**Staff status label:** ok / rem / warn. **Boss status codes:** top, ok, good, new, rem, w1, w2, w3, w4, review, none, noleads, absent.

### 4a. Exclusions from overdue and warnings (set by Mannveer 25 Nov 2026)
These apply to EVERY run: 9:30 AM staff emails, 3 PM reminders, branch manager reports and the boss email (overdue counts, overdue lists, WARNING RISK, strikes).
1. **Retained clients are excluded.** Once a counselor retains a client, any open or overdue task / scheduled call for that client is NOT overdue, NOT a reminder item, NOT a warning risk and NEVER a strike.
   - Retained deal = Deals with Initial_Payment_Confirmation = 'Yes' (any date). Pull their `id` and `Contact_Name.id`.
   - Converted leads: `select id, Converted_Deal, Converted_Contact from Leads where (Converted__s = true and Converted_Date_Time >= '<90 days ago>')` (page with limit 2000).
   - Exclude an activity when its What_Id (or Who_Id) is: a retained deal, the contact of a retained deal, or a lead whose Converted_Deal is a retained deal.
   - Also drop such leads from "pending leads" (no call / note) lists.
   - Show the excluded count once in the run summary (not in staff emails).
2. **Cancelled calls are excluded.** A call with **Outgoing_Call_Status = 'Cancelled'** is never overdue, never a reminder item, never a warning risk and never a strike. Do not list it anywhere in the emails. (It does not count as a completed call either: Calls made stays as defined in section 3.)
3. **Leads moved to Reema are excluded for the previous owner.** If a lead's CURRENT Owner is **Reema Rawalia (user id 1126240000001596001, reema@surreyic.ca, Marketing Department)**, then no other user is charged for that lead: its open/overdue tasks and scheduled calls (even if the activity is still owned by the counselor), its pending-lead status and its warning risk are NOT counted for anyone. Never a strike. Check the current Owner of every lead behind an activity: `select id, Owner from Leads where id in (...)` (max 50 ids per query; batch). Reema is out of scope, so these items appear in nobody's email. Show the excluded count once in the run summary.
4. COQL: `$se_module` cannot be used in WHERE. Pull the activities, then filter in Python. Use `Outgoing_Call_Status not in ('Cancelled','Completed')` or filter in Python.

### 4b. Warnings only for uncleared 3 PM reminder items (set by Mannveer 27 Nov 2026, from report day 27 Nov 2026, India AND Canada)
A strike (serious miss) can ONLY come from an item that the person was already told about in the **3 PM pending-activities reminder of the report day** and that is **still not cleared at the end of the report day** (23:59 local).
- Leads created or assigned to a person AFTER that day's 3 PM reminder never count as a serious miss for that report day. They are listed in the next morning's email as "new – contact within 24 hours" and can only become a strike if they appear in a later 3 PM reminder and are still not cleared by the end of that day.
- "Cleared" = lead has a call, note or scheduled call (any time up to 23:59 of the report day); task/scheduled call completed, rescheduled to a future date, or cancelled.
- A lead contacted late but before 23:59 of the report day is cleared: no strike (show it in "Things that are not correct" as late, reminder only).
- The 3 PM runs write their item list to the project doc `claude/surrey-3pm-reminder-log.md` (one section per date and office: person → lead/task/call ids, warning-risk yes/no). The 9:30 AM run reads that section for the report day. If the section is missing (3 PM run failed or not logged), rebuild it: items that were pending at 3:00 PM local on the report day (lead owned by the person, created before 3 PM that day, no call/note/scheduled call by 3 PM; tasks/calls already overdue at 3 PM) and still not cleared at 23:59. When unsure, give a reminder, not a strike.
- Strike escalation (section 4) is unchanged; only what counts as a serious miss changed.
- Staff emails must always say: "Please contact every lead created or assigned to you within 24 hours."

## 5. 9:30 AM staff run: step by step
1. Read this runbook, `claude/surrey-email-engine.py`, `claude/surrey-email-engine-extra.py` and `claude/surrey-strike-log.md`.
2. Save them as `email_engine.py` and `email_engine_extra.py` in the same folder. **Size tweak:** in `email_engine.py` change `P[:40]` to `P[:15]` and `len(P)-40` to `len(P)-15` (the heading still shows the full count, and "+ N more in Zoho CRM" covers the rest).
3. Confirm the Zoho Mail account (rule 0.3).
4. Pull users (section 2), attendance (2a), metrics (3).
5. Update strike levels using the strike log + today's serious misses (4). Skip absent / grace staff.
6. Build `data.json` and run `python3 email_engine.py staff data.json out/`.
7. Minify each HTML: collapse whitespace **only where it contains a line break** between tags (`re.sub(r'>[ \t]*\n\s*<', '><', s)`), never remove single spaces between inline tags (that glues words like "5. 39" together). Then put each tag on its own line (`'><'` → `'>\n<'`) so it can be read in full. **Zoho Mail rejects bodies around 60 KB+ (error MORE_THAN_MAX_LENGTH). Keep every email under ~45 KB**; if larger, cap the overdue list at 15 and the pending list at 15.
8. Send with `ZohoMail_send_mail`: accountId 4729951000000002002, fromAddress mannveer@surreyic.com, contentType html, To = staff member, **ccAddress = ratika@surreyic.ca only for Ludhiana staff** (2c). Subject `Daily CRM Report – <Full Name> – <Day, DD Mon YYYY>`; warning 1–2 prefix `⚠️ WARNING <n> – `. Level 3–4 / 5: drafts (with the same CC rule).
   - **To keep the run's context small, send through `general-purpose` subagents** (model sonnet), 3 emails per subagent, run in parallel. Tell each subagent the exact file path, To, CC, subject and accountId, to Read the whole file and send it verbatim exactly once, never to use delete/draft/forward tools, and to report the messageId.
9. (The branch manager reports are separate scheduled tasks – section 9.)
10. Rewrite `claude/surrey-strike-log.md` with updated levels + a dated history line per strike (keep 60 days).
11. Finish with a short summary: sent, drafted, skipped (absent / leave / grace / disabled), errors.

## 6. data.json schemas (9:30 AM staff + boss)
**Staff** `{"date_label": "Monday, 23 Nov 2026", "staff": [ {...} ]}` with `user_id, full_name, first_name, email, office, role, kpis{leads_assigned, calls_made, calls_scheduled, notes, overdue, leads_created, tasks_created, converted, retained, crm_actions}, warning_level, status, intro, status_text, time{tz, apps[{name, minutes[], detail}]} (section 3c; legacy time{tz, first, last, span, active_hours, longest_gap, actions, breakdown} still renders the old CRM-only section), done[], incorrect[], pending[{name, source, arrived, id}], overdue_items[{subject, due, days, id, module}]`. For grace staff, status_text must say "NEW – training period until 25 Nov, no warnings". Put backlog (pre-20 Nov) leads AFTER the warning-window leads in `pending`, and say in `incorrect` how many are backlog.

**Boss** `{date_label, month_label, kpis{leads_assigned, calls, converted, retained, warnings}, decisions[], targets[{flag, name, target, mtd, day, days_left, needed_per_day, on_pace}], target_note, offices[{flag, name, verdict, rows[[label, value]]}], focus_text, india[], canada[], insights[], repeat[], termination[]}`. India/Canada rows: `{name, role, leads_in, calls, overdue, converted, crm_time, status}`. `verdict` is one of HIGH PRIORITY / WATCH / STABLE.

## 7. Boss email extras (management visibility, added 22 Nov 2026, targets added 25 Nov 2026)
- **Targets section (always):** `targets` has exactly 3 entries in this order: 🇮🇳 Ludhiana (300), 🇮🇳 Karnal (50), 🇨🇦 Surrey Canada (200), computed as in 3b. India entries use the IST report day; Canada uses the PT report day. `day` = retained on the report day. The template shows MTD / target, %, still needed, pace needed per day, working days left, ON PACE / BEHIND PACE, and the all-office total. `target_note` states the MTD date range, working days (and holidays), working days left per country, and any retained deals not credited to a branch.
- **Office cards:** 3 cards: Ludhiana office, Karnal office, Canada office (split India into Ludhiana and Karnal using 2b). The template lays out 3 cards per row on desktop and stacks them on phones. Pick verdicts from the targets: the office furthest behind its target pace = HIGH PRIORITY.
- In `offices[].rows` and `insights`, always show for each office: leads assigned vs contacted, calls completed vs missed (Call_Type Missed, not returned), follow-ups completed vs pending, overdue tasks/calls, meetings scheduled/completed (Events), deals retained, deals at risk (this month, payment not confirmed), warnings issued. Keep completed / pending / overdue clearly separated.
- Decisions: include the "payment Yes but no Date Confirmation" count per branch (3b) when it is above 0.
- Never mention Mannveer Singh except in the signature. Attendance insights as in 2a.

## 8. 3 PM pending-activities reminder (India 3 PM IST, Canada 3 PM PT)
Purpose: tell each person everything still pending **right now** so they finish it before the end of the shift.
1. Read this runbook + both engine files + strike log. Confirm the mail account.
2. Staff: in-scope users of that office (section 2), present today in Zoho People (2a). Grace staff included (TRAINING PERIOD box).
3. Data (live, at run time, local tz): pending leads (warning window, no call/note/scheduled call), overdue scheduled calls, overdue tasks, missed calls today not returned, tasks/calls due today not done, Events today, backlog count + top 10.
4. **WARNING RISK** = an item that will be a serious miss in tomorrow's report if not done today: lead in the warning window that arrived before today 00:00 local (it will be 24h+ old by the end of today, which is what tomorrow's report judges), or a task/call due ≥ 20 Nov whose due date is ≤ today − 2 (it will be more than 2 days overdue in tomorrow's report). Never mark risk for grace staff, backlog items, retained clients, cancelled calls or leads now owned by Reema (4a).
5. JSON `{"date_label", "time_label": "3:00 PM IST" | "3:00 PM PT", "staff": [ {user_id, full_name, first_name, email, office, tz, grace, grace_until, counts{pending_leads, overdue_calls, overdue_tasks, due_today, meetings, missed_calls}, risk_count, leads[], overdue_calls[], overdue_tasks[], due_today[], missed_calls[], meetings[], backlog_count, backlog[]} ]}`; each item `{name, detail, module, id, risk}` where module is the CRM tab (Leads, Calls, Tasks, Events, Deals, Contacts) so every row links to the record.
6. Run `python3 email_engine_extra.py reminder data.json out/`, minify, send via subagents (as 5.8). Subject `Pending Activities – 3 PM Reminder – <Full Name> – <Day, DD Mon YYYY>`. CC ratika@surreyic.ca for Ludhiana staff only. No CC for Karnal or Canada.
7. If someone has zero pending items, still send a short "All clear" version (the template handles it).
8. Never record strikes in the 3 PM run. Never update the strike log from it.
9. Summary: who got a reminder, how many WARNING RISK items in total, who was skipped.

## 9. Branch Manager daily reports (Ludhiana, Karnal, Surrey Canada)
**Since 27 Nov 2026 these are Part B of the India / Canada 9:30 AM staff runs (to save usage). The old separate 9:45 tasks are paused. Reuse the staff-run data; query only what is missing.**
One template for all three: `python3 email_engine_extra.py branch data.json out.html` (mode `ratika` still works and gives the same result).

| Branch | Manager / To | CC | Greeting | Time zone | Target | Scheduled task |
|---|---|---|---|---|---|---|
| Ludhiana | ratika@surreyic.ca | bsidhu@surreyic.com, gsidhu@surreyic.ca | Dear Ratika, | IST | 300 | India 9:30 AM run (merged) |
| Karnal | aman@surreyic.com | bsidhu@surreyic.com, gsidhu@surreyic.ca | Dear Amanpreet, | IST | 50 | India 9:30 AM run (merged) |
| Surrey Canada | jasmine@surreyic.ca | bsidhu@surreyic.com, gsidhu@surreyic.ca | Dear Jasmine, | PT | 200 | Canada 9:30 AM run (merged) |

- Subject `Branch Manager Daily Report – <Branch> – <Day, DD Mon YYYY>` (the report day).
- Scope: that branch's staff only (2b). Report day = previous calendar day in the branch time zone (Monday covers Saturday). Note: Amanpreet and Jasmine are also counselors in their own branch, so they appear in their own employee table. Keep the tone neutral (names, not "you").
- Targets and pace: section 3b.
- JSON: `{manager_first, branch, tz_label, date_label, month_label, target, mtd_retained, day_retained, days_left, needed_per_day, on_pace, team{leads_in, contacted, calls, missed_calls, followups_done, followups_pending, overdue, converted, meetings}, rows[{name, role, leads_in, contacted, calls, notes, pending, overdue, converted, retained, mtd_retained, status}], retained_list[], top[], completed[], not_completed[], uncontacted[], overdue_list[], at_risk_deals[], absent[], actions[], support[]}` (list items `{name, detail, module, id, risk}`). For Ludhiana use `manager_first: "Ratika", branch: "Ludhiana", tz_label: "IST"`; Karnal `"Amanpreet", "Karnal", "IST"`; Canada `"Jasmine", "Surrey Canada", "PT"`.
- `followups_pending` = open tasks owned by the branch staff that are not yet due at the end of the report day. `overdue` = open tasks + scheduled calls past due at the end of the report day. If more items became due on a holiday since then, say so in `not_completed`.
- `at_risk_deals` must include the branch's "payment Yes but no Date Confirmation" deals (3b) with the reason "payment marked Yes but no Date Confirmation, so it does not count toward the target", and the action plan must say how much MTD would rise if they are fixed.
- Content: A. team performance + employee table; B. completed (retained deals with links, top performers, follow-ups done); C. not completed (leads not contacted, overdue calls/tasks, deals at risk with links, employees missing responsibilities, attendance); D. **action plan** (specific, actionable: who to follow up with, which deals, daily retained pace needed, corrective actions) + who needs support.
- Mobile: the employee table hides Leads, Contacted, Conv. and Ret. on phones (they stay on desktop). Size: keep under ~45 KB (lists are capped at 8 in the template).

## 10. Writing style
- Professional, clear, firm but respectful. First names. Short sentences. Say exactly what is wrong and what to do today.
- Warning emails state the level, the specific misses (lead names + links), and what happens if it repeats.
- Boss email: "Dear Boota Sir and Gurjot Sir,". Branch reports: "Dear Ratika," / "Dear Amanpreet," / "Dear Jasmine,". Lead with decisions / actions, not raw data.
