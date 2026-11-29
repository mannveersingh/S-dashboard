"""Surrey Immigration – extra email templates (added 22 Nov 2026, branch reports generalised 25 Nov 2026).
Needs email_engine.py (project doc claude/surrey-email-engine.py) saved in the same folder.
Usage:
  python3 email_engine_extra.py reminder data.json out_dir/   -> 3 PM pending-activities email per staff (out_dir/<user_id>.html)
  python3 email_engine_extra.py branch   data.json out.html   -> Branch Manager daily report (Ludhiana / Karnal / Surrey Canada)
  python3 email_engine_extra.py ratika   data.json out.html   -> same as branch (kept for the Ludhiana scheduled task)
Schemas: see runbook sections 8 and 9."""
import json, sys, os
from email_engine import (E, CRM_BASE, RED, DEEP, GREY, LINE, SOFT, GREEN, AMBER, GRAD, FONT,
                          shell, kpis, h, section, badge, alert, numbered, link_table)

def url(module, rid):
    return f"{CRM_BASE}{module}/{rid}"

def risk_table(head, rows, more=0, compact=False):
    """rows: [dict(name, detail, module, id, risk(bool))] – adds a WARNING RISK badge."""
    r = ""
    for i, x in enumerate(rows):
        bg = "#FFF4F4" if x.get("risk") else (SOFT if i % 2 else "#fff")
        tag = ((f' <b style="color:{RED};font-size:10px;">⚠ RISK</b>' if compact else " " + badge("WARNING RISK", "w")) if x.get("risk") else "")
        r += (f'<tr style="background:{bg};"><td style="padding:9px 10px;border-bottom:1px solid {LINE};font-weight:600;">{E(x["name"])}{tag}'
              f'<div style="font-size:11px;font-weight:400;color:{GREY};margin-top:2px;">{E(x["detail"])}</div></td>'
              f'<td align="right" style="padding:9px 10px;border-bottom:1px solid {LINE};white-space:nowrap;"><a href="{E(url(x["module"], x["id"]))}" style="color:{RED};font-weight:700;text-decoration:none;">Open →</a></td></tr>')
    if more:
        r += f'<tr><td colspan="2" style="padding:10px;color:{GREY};font-size:12px;">+ {more} more in Zoho CRM</td></tr>'
    return (f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="tbl" style="font-size:13px;border:1px solid {LINE};border-radius:8px;border-collapse:separate;overflow:hidden;">'
            f'<tr style="{GRAD}color:#fff;"><td style="padding:9px 10px;font-weight:700;">{E(head[0])} · {E(head[1])}</td><td style="padding:9px 10px;"></td></tr>{r}</table>')

def block(title, rows, head, cap, empty):
    if not rows:
        return section(h(title, GREEN) + f'<p style="margin:0;font-size:13px;color:{GREEN};">✔ {empty}</p>')
    rows = sorted(rows, key=lambda x: not x.get("risk"))
    return section(h(f"{title} ({len(rows)})", RED) + risk_table(head, rows[:cap], max(0, len(rows) - cap)))

# ---------------------------------------------------------------- 3 PM REMINDER
def reminder_email(d):
    """d: user_id, full_name, first_name, email, office, tz, time_label, date_label, grace (bool), grace_until,
    counts{pending_leads, overdue_calls, overdue_tasks, due_today, meetings, missed_calls}, risk_count,
    leads[], overdue_calls[], overdue_tasks[], due_today[], missed_calls[], meetings[], backlog_count, backlog[]
    each item = {name, detail, module, id, risk}"""
    c = d["counts"]
    col = lambda v: RED if v else GREEN
    body = kpis([(c["pending_leads"], "Leads to follow up", col(c["pending_leads"])),
                 (c["overdue_calls"], "Overdue calls", col(c["overdue_calls"])),
                 (c["overdue_tasks"], "Overdue tasks", col(c["overdue_tasks"])),
                 (c["missed_calls"], "Missed calls to return", col(c["missed_calls"])),
                 (c["due_today"], "Due today, not done", AMBER if c["due_today"] else GREEN)])
    rc = d.get("risk_count", 0)
    if d.get("grace"):
        box = alert(f'{badge("TRAINING PERIOD", "info")} &nbsp;<b>You are in your 5-day training period (until {E(d["grace_until"])}).</b><br>'
                    'No warnings will be issued during this time, but please use this list to practise completing every activity before you leave today.')
    elif rc:
        box = alert(f'{badge("ACTION BEFORE END OF DAY", "w")} &nbsp;<b>{rc} item(s) marked WARNING RISK</b> will count as a serious miss in tomorrow\'s report if they are not done today.<br>'
                    'A serious miss is a lead with no call, note or scheduled call after 24 hours, or a task or call more than 2 days overdue.')
    elif sum(c.values()):
        box = alert(f'{badge("REMINDER", "rem")} &nbsp;<b>No warning risk right now.</b> Please still finish the items below before the end of the day.')
    else:
        box = alert(f'{badge("ALL CLEAR", "ok")} &nbsp;<b>Great work. Nothing is pending in CRM right now.</b>', "green")
    body += section(f'<p style="margin:0 0 14px;">Hi <b>{E(d["first_name"])}</b>,</p>'
                    f'<p style="margin:0 0 16px;">This is your <b>{E(d["time_label"])}</b> check of Zoho CRM. Below is everything still pending for you right now, '
                    f'so you can complete it before your shift ends. Click <b>Open →</b> to go straight to the record.</p>{box}')
    body += block("🔥 Leads waiting for a call, note or scheduled call", d["leads"], ("Lead", "Source · Arrived"), 25, "Every new lead has been contacted.")
    body += block("📞 Overdue scheduled calls", d["overdue_calls"], ("Call", "Was due"), 15, "No overdue calls.")
    body += block("⏰ Overdue tasks", d["overdue_tasks"], ("Task", "Was due"), 15, "No overdue tasks.")
    body += block("📲 Missed calls not returned", d["missed_calls"], ("Caller", "Missed at"), 15, "Every missed call has been returned.")
    body += block("🗓 Calls, tasks and follow-ups due today", d["due_today"], ("Item", "Due"), 15, "Nothing else due today.")
    body += block("🤝 Meetings today / pending", d["meetings"], ("Meeting", "Time"), 10, "No meetings booked in CRM today.")
    if d.get("backlog_count"):
        body += section(h(f"📦 Older backlog: {d['backlog_count']} lead(s) from before 20 Nov with no call or note", DEEP)
                        + f'<p style="margin:0 0 10px;font-size:13px;color:#374151;">These do not cause warnings, but please clear them when you have time.</p>'
                        + risk_table(("Lead", "Source · Arrived"), d["backlog"][:10], max(0, d["backlog_count"] - 10)))
    body += section(h("✅ Before you leave today") + numbered([
        "Clear every item marked <b>WARNING RISK</b> first.",
        "Call each lead and <b>log the call</b>. If there is no answer, <b>schedule a follow-up call</b>.",
        "Add a <b>note</b> with the outcome on every lead you worked on.",
        "Mark tasks <b>Completed</b> or move them to a new date. Do not leave them overdue."]))
    body += section(f'<table role="presentation" cellpadding="0" cellspacing="0" align="center"><tr><td class="btn" style="{GRAD}border-radius:8px;"><a href="{CRM_BASE}Leads" style="display:inline-block;padding:13px 28px;color:#fff;font-weight:700;font-size:14px;text-decoration:none;{FONT}">Open Zoho CRM</a></td></tr></table>', "18px 28px")
    body += section(f'<p style="margin:0;font-size:13px;color:#374151;">If something here is wrong, reply to this email and it will be corrected.</p><p style="margin:16px 0 22px;font-size:13px;">Regards,<br><b>Mannveer Singh</b><br><span style="color:{GREY};">CRM Administration · Surrey Immigration Consultancy</span></p>', "6px 28px 4px")
    return shell("Pending Activities – 3 PM Reminder", f'{E(d["full_name"])} · {E(d["date_label"])}', body)

# ---------------------------------------------------------------- BRANCH MANAGER (Ludhiana / Karnal / Surrey Canada)
def branch_email(d):
    """d: manager_first (default "Ratika"), branch (default "Ludhiana"), tz_label ("IST"/"PT"),
    date_label, month_label, target, mtd_retained, day_retained, days_left, needed_per_day, on_pace (bool),
    team{leads_in, contacted, calls, missed_calls, followups_done, followups_pending, overdue, converted, meetings},
    rows[{name, role, leads_in, contacted, calls, notes, pending, overdue, converted, retained, mtd_retained, status}],
    retained_list[{name, detail, module, id}], top[html], completed[html],
    not_completed[html], uncontacted[{name, detail, module, id, risk}], overdue_list[...], at_risk_deals[...],
    absent[html], actions[html], support[html]"""
    mgr = d.get("manager_first", "Ratika"); br = d.get("branch", "Ludhiana")
    t = d["team"]
    pct = round(100 * d["mtd_retained"] / d["target"]) if d["target"] else 0
    tcol = GREEN if d["on_pace"] else (AMBER if pct >= 50 else RED)
    body = kpis([(f'{d["mtd_retained"]}/{d["target"]}', "Retained this month vs target", tcol),
                 (d["day_retained"], "Retained on report day", GREEN if d["day_retained"] else GREY),
                 (d["needed_per_day"], "Needed per working day", AMBER),
                 (t["calls"], "Calls completed", DEEP),
                 (t["overdue"], "Overdue items", RED if t["overdue"] else GREEN)])
    bar = (f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 4px;"><tr>'
           f'<td style="background:#EFE3E4;border-radius:6px;height:14px;font-size:0;line-height:0;"><div style="width:{max(2, min(pct, 100))}%;background:{tcol};height:14px;border-radius:6px;"></div></td></tr></table>'
           f'<div style="font-size:12px;color:{GREY};">{pct}% of the {E(d["month_label"])} target of <b>{d["target"]}</b> · '
           f'{max(0, d["target"] - d["mtd_retained"])} still needed · {d["days_left"]} working day(s) left · need <b>{d["needed_per_day"]}</b> retained per day</div>')
    verdict = ("The team is <b>on pace</b> for the monthly target." if d["on_pace"] else
               "The team is <b>behind pace</b> for the monthly target. Focus on the action plan below.")
    body += section(f'<p style="margin:0 0 12px;">Dear <b>{E(mgr)}</b>,</p><p style="margin:0 0 14px;">Here is the {E(br)} team\'s Zoho CRM report for <b>{E(d["date_label"])}</b> ({E(d.get("tz_label", "IST"))}). {verdict}</p>{bar}')
    # A
    body += section(h("A. Team performance") + numbered([
        f'Leads received: <b>{t["leads_in"]}</b> · contacted (call, note or scheduled call): <b>{t["contacted"]}</b>',
        f'Calls completed: <b>{t["calls"]}</b> · missed calls not yet returned: <b>{t["missed_calls"]}</b>',
        f'Follow-up tasks completed: <b>{t["followups_done"]}</b> · open and not yet due: <b>{t["followups_pending"]}</b> · overdue: <b>{t["overdue"]}</b>',
        f'Converted to deals: <b>{t["converted"]}</b> · meetings in CRM: <b>{t["meetings"]}</b>']))
    # employee table – Contacted, Conv., Ret. hide on phones (class hm)
    heads = [("Leads", "hm"), ("Contacted", "hm"), ("Calls", ""), ("Pend.", ""), ("Over&shy;due", ""), ("Conv.", "hm"), ("Ret.", "hm"), ("MTD", "")]
    th = "".join(f'<td align="center" {f"class={c} " if c else ""}style="padding:8px 2px;font-weight:700;font-size:11px;">{x}</td>' for x, c in heads)
    SC = {"ok": (GREEN, "On track"), "rem": (AMBER, "Reminder"), "new": (GREY, "New"), "absent": (GREY, "Absent"), "top": (GREEN, "Top"),
          "w1": (RED, "Warning 1"), "w2": (RED, "Warning 2"), "w3": (RED, "Warning 3"), "w4": (RED, "Final"), "review": (DEEP, "Review")}
    tr = ""
    for i, r in enumerate(d["rows"]):
        c, lab = SC.get(r["status"], (GREY, r["status"]))
        vals = [r["leads_in"], r["contacted"], r["calls"], r["pending"], r["overdue"], r["converted"], r["retained"], r["mtd_retained"]]
        cells = "".join(f'<td align="center" {f"class={heads[j][1]} " if heads[j][1] else ""}style="padding:7px 2px;border-bottom:1px solid {LINE};">{E(v)}</td>' for j, v in enumerate(vals))
        bg = "#FDF2F2" if r["status"] in ("w1", "w2", "w3", "w4", "review") else (SOFT if i % 2 else "#fff")
        tr += (f'<tr style="background:{bg};"><td style="padding:7px;border-bottom:1px solid {LINE};font-weight:600;">{E(r["name"])}'
               f'<div style="font-size:10px;font-weight:400;color:{GREY};">{E(r.get("role", ""))}</div></td>{cells}'
               f'<td style="padding:7px 4px;border-bottom:1px solid {LINE};color:{c};font-weight:700;font-size:11px;">{lab}</td></tr>')
    body += section(h("Employee-wise performance") + f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="tbl" style="font-size:12px;border:1px solid {LINE};border-collapse:separate;border-radius:8px;overflow:hidden;"><tr style="{GRAD}color:#fff;"><td style="padding:8px;font-weight:700;">Team member</td>{th}<td style="padding:8px 4px;font-weight:700;">Status</td></tr>{tr}</table>'
                    + f'<p style="margin:6px 0 0;font-size:11px;color:{GREY};">Pend. = leads from 20 Nov onward with no call or note by anyone. Overdue = open tasks and scheduled calls past their due date. Ret. = Initial Payment Confirmation "Yes" with Date Confirmation on that day, credited to the deal’s Counselor Owner. MTD = retained this month.</p>')
    # B
    b = list(d.get("completed", []))
    if d.get("top"): b += d["top"]
    body += section(h("B. Activities completed", GREEN) + (numbered(b) if b else '<p style="margin:0;font-size:13px;">No completed activities recorded.</p>'))
    if d.get("retained_list"):
        body += section(h(f"💰 Deals retained on the report day ({len(d['retained_list'])})", GREEN) + risk_table(("Deal", "Counselor"), d["retained_list"][:8], max(0, len(d["retained_list"]) - 8), compact=True))
    # C
    body += section(h("C. Activities not completed", RED) + (numbered(d["not_completed"]) if d.get("not_completed") else '<p style="margin:0;font-size:13px;">Everything was completed.</p>'))
    if d.get("uncontacted"):
        body += section(h(f"Leads not contacted ({len(d['uncontacted'])})", RED) + risk_table(("Lead", "Counselor · Arrived"), d["uncontacted"][:8], max(0, len(d["uncontacted"]) - 8), compact=True))
    if d.get("overdue_list"):
        ol = sorted(d["overdue_list"], key=lambda x: not x.get("risk"))
        body += section(h(f"Overdue calls and tasks ({len(ol)})", RED) + risk_table(("Item", "Counselor · Due"), ol[:8], max(0, len(ol) - 8), compact=True))
    if d.get("at_risk_deals"):
        body += section(h(f"Deals needing immediate attention ({len(d['at_risk_deals'])})", AMBER) + risk_table(("Deal", "Counselor · Reason"), d["at_risk_deals"][:8], max(0, len(d["at_risk_deals"]) - 8), compact=True))
    if d.get("absent"):
        body += section(h("Attendance") + numbered(d["absent"]))
    # D
    body += section(alert('<b style="color:' + RED + ';font-size:14px;">D. Your action plan for today</b><br>' + "<br>".join(f"<b>{i}.</b> {x}" for i, x in enumerate(d["actions"], 1))))
    if d.get("support"):
        body += section(h("Team members who need support or supervision") + numbered(d["support"]))
    body += section(f'<table role="presentation" cellpadding="0" cellspacing="0" align="center"><tr><td class="btn" style="{GRAD}border-radius:8px;"><a href="{CRM_BASE}Deals" style="display:inline-block;padding:13px 28px;color:#fff;font-weight:700;font-size:14px;text-decoration:none;{FONT}">Open Zoho CRM</a></td></tr></table>', "18px 28px")
    body += section(f'<p style="margin:6px 0 22px;font-size:13px;">Regards,<br><b>Mannveer Singh</b><br><span style="color:{GREY};">CRM Administration · Surrey Immigration Consultancy</span></p>')
    return shell(f"Branch Manager Daily Report – {br}", E(d["date_label"]), body, 680)

ratika_email = branch_email  # backwards compatible name

if __name__ == "__main__":
    mode, src, out = sys.argv[1], sys.argv[2], sys.argv[3]
    data = json.load(open(src))
    if mode == "reminder":
        os.makedirs(out, exist_ok=True)
        for u in data["staff"]:
            u.setdefault("date_label", data.get("date_label", "")); u.setdefault("time_label", data.get("time_label", "3:00 PM"))
            open(os.path.join(out, f'{u["user_id"]}.html'), "w").write(reminder_email(u))
        print(f'{len(data["staff"])} reminder emails written to {out}')
    elif mode in ("branch", "ratika"):
        open(out, "w").write(branch_email(data)); print("branch manager email written to", out)
