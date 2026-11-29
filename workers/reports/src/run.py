"""Surrey Immigration CRM reports – main runner.

  python src/run.py staff    --office india|canada   # 9:30 AM staff emails + branch manager report(s)
  python src/run.py reminder --office india|canada   # 3 PM pending-activities reminders (+ writes 3 PM log)
  python src/run.py preview                          # 7 AM warning preview to Mannveer (India)
Options: --day YYYY-MM-DD (override report day), --dry (build HTML only, send nothing), --force (ignore sent log)
"""
import argparse, json, math, os, re, sys, calendar
from datetime import datetime, timedelta, time as dtime
from zoneinfo import ZoneInfo
import yaml

sys.path.insert(0, os.path.dirname(__file__))
import email_engine as EE, email_engine_extra as EX
from zoho import Zoho
import data as D, rules as R, state as S, writer as W

OUT = os.path.join(os.path.dirname(__file__), "..", "out")

def cfg_load():
    c = yaml.safe_load(open(os.path.join(os.path.dirname(__file__), "..", "config", "settings.yaml")))
    if os.environ.get("TEST_MODE") in ("0", "1"):
        c["test_mode"] = os.environ["TEST_MODE"] == "1"
    return c

def log_to_dashboard(key, to, cc, subject, html, mid, test):
    """Save every sent email in the dashboard (Emails sent page). Skipped if Supabase isn't configured."""
    if not (os.environ.get("SUPABASE_URL") and os.environ.get("SUPABASE_SERVICE_ROLE_KEY")):
        return
    try:
        import requests
        parts = key.split(":")
        kind = {"staff": "staff_daily", "reminder": "reminder_3pm", "branch": "branch", "preview": "preview", "boss": "boss"}.get(parts[0], parts[0])
        sid = parts[-1] if parts[0] in ("staff", "reminder") else None
        k = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
        requests.post(os.environ["SUPABASE_URL"].rstrip("/") + "/rest/v1/email_log", timeout=30,
                      headers={"apikey": k, "Authorization": f"Bearer {k}", "Content-Type": "application/json", "Prefer": "return=minimal"},
                      json={"kind": kind, "staff_id": sid, "to_addr": to, "cc_addr": cc, "subject": subject,
                            "message_id": mid, "test_mode": bool(test), "html": html})
    except Exception as e:
        print("dashboard log skipped:", e)

def minify(h):
    return re.sub(r">[ \t]*\n\s*<", "><", h)

def send(z, cfg, key, to, subject, html, cc=None, args=None):
    os.makedirs(OUT, exist_ok=True)
    fn = os.path.join(OUT, re.sub(r"[^\w.-]", "_", key) + ".html")
    open(fn, "w").write(html)
    if args and args.dry:
        print("DRY:", key, "->", to, cc or ""); return
    if S.already_sent(key) and not (args and args.force):
        print("Already sent, skip:", key); return
    if cfg["test_mode"]:
        subject = "[TEST] " + subject
        banner = f'<div style="background:#FFF4E5;padding:8px;font:12px Arial">TEST MODE – real To: {to}' + (f' · CC: {cc}' if cc else '') + '</div>'
        html = re.sub(r"(<body[^>]*>)", r"\1" + banner, html, count=1) if "<body" in html else banner + html
        to, cc = cfg["test_to"], None
    mid = z.send(to, subject, minify(html), cc)
    S.mark_sent(key, {"to": to, "cc": cc, "subject": subject, "messageId": mid, "at": datetime.utcnow().isoformat()})
    log_to_dashboard(key, to, cc, subject, html, mid, cfg["test_mode"])
    print("SENT:", key, mid)

def label(day):
    return datetime.strptime(day, "%Y-%m-%d").strftime("%A, %d %b %Y")

def hm(dt):
    return dt.strftime("%I:%M %p").lstrip("0")

def minutes(dts, tz):
    z = ZoneInfo(tz)
    return [d.astimezone(z).hour * 60 + d.astimezone(z).minute for d in dts]

def is_holiday_today(cfg, office):
    o = cfg["offices"][office]
    now = datetime.now(ZoneInfo(o["tz"]))
    return now.weekday() == 6 or now.date().isoformat() in o.get("holidays", [])

# ------------------------------------------------------------------ STAFF + BRANCH
def run_staff(args, cfg, z):
    office = args.office
    if not args.day and is_holiday_today(cfg, office):
        print("Holiday / Sunday – nothing sent"); return
    o = cfg["offices"][office]; tz = o["tz"]
    day = args.day or D.report_day(cfg, office)
    users = D.staff(z, cfg, office)
    att = D.attendance(z, cfg, day, users)
    facts = D.collect(z, cfg, office, day, users)
    if not users or sum(len(f["leads"]) for f in facts.values()) == 0:
        raise SystemExit("CRM data looks empty – nothing sent")
    sign = D.sign_times(z, cfg, office, day, users)
    strike = S.load("strike_log.json", {})
    log3 = S.load("three_pm_log.json", {}).get(day, {}).get(office)
    occasion = cfg.get("occasions", {}).get(datetime.now(ZoneInfo(tz)).date().isoformat())
    a, b = D.day_window(tz, day)
    results, wfacts = {}, []
    for u in users:
        uid, f = u["id"], facts[u["id"]]
        present = att.get(uid) in ("Present", "Not found", "Unknown")
        logged = set(log3[uid]) if log3 and uid in log3 else (set() if log3 else None)
        misses = R.serious_misses(cfg, office, day, f, logged, set(o.get("holidays", [])))
        new_state, status, lab, note = R.decide(cfg, uid, day, strike.get(uid), misses, present)
        pend = [l for l in f["leads"] if l["first_touch"] is None]
        late = [l for l in f["leads"] if l["first_touch"] and a <= l["first_touch"] <= b and (l["first_touch"] - l["created"]).total_seconds() > 86400]
        results[uid] = dict(user=u, f=f, misses=misses, state=new_state, status=status, label=lab, note=note,
                            present=present, pending=pend, late=late)
        if present:
            wfacts.append({"user_id": uid, "first_name": u["first_name"], "date_label": label(day), "status": status,
                           "warning_note": note, "occasion": occasion, "attendance": att.get(uid),
                           "calls_made": len(f["made"]), "notes": len(f["notes"]), "leads_assigned": len(f["leads_in"]),
                           "retained": len(f["retained"]), "converted": len(f["deals"]), "pending_leads": len(pend),
                           "late_leads": len(late), "missed_items": [m["name"] for m in misses][:5],
                           "clean_days": new_state.get("clean_days", 0),
                           "oldest_pending": [p["name"] + " (" + p["created"].strftime("%d %b") + ")" for p in sorted(pend, key=lambda x: x["created"])[:3]]})
    texts = W.write(cfg, wfacts)
    hist = S.load("strike_history.json", [])
    for uid, r in results.items():
        u, f = r["user"], r["f"]
        if not r["present"]:
            hist.append({"day": day, "user": u["full_name"], "result": "absent – no email"}); continue
        t = texts[uid]
        lvl = r["state"]["level"]
        st = "ok" if r["status"] in ("ok", "relief") and not r["pending"] else ("rem" if r["status"] in ("rem", "new", "relief", "ok") else "warn")
        intro = t["intro"]
        if r["status"] == "relief":
            intro = f'<div style="background:#EEFAF2;border-left:4px solid #15803D;padding:10px;margin-bottom:8px">{r["note"]}</div>' + intro
        stext = {"new": "NEW – training period, no warnings", "rem": "First serious miss – this is a reminder only.",
                 "relief": "Relief today – no warning."}.get(r["status"], r["note"] or "")
        if r["misses"]:
            stext += "<br>" + "<br>".join(f'• <a href="{EX.url(m["module"], m["id"])}">{m["name"]}</a> – {m["detail"]}' for m in r["misses"][:10])
        ev = f["crm_events"]
        d = {"user_id": uid, "full_name": u["full_name"], "first_name": u["first_name"], "date_label": label(day),
             "kpis": {"leads_assigned": len(f["leads_in"]), "calls_made": len(f["made"]), "calls_scheduled": len(f["sched"]),
                      "notes": len(f["notes"]), "overdue": len(f["open_tasks"]) + len(f["open_calls"]),
                      "leads_created": len(f["leads_new"]), "tasks_created": len(f["tasks_created"]),
                      "converted": len(f["deals"]), "retained": len(f["retained"]), "crm_actions": len(ev)},
             "warning_level": lvl if r["status"].startswith("w") else 0, "status": st, "intro": intro, "status_text": stext,
             "time": {"tz": o["tz_label"], "apps": [
                 {"name": "CRM", "minutes": minutes(ev, tz), "detail": ", ".join(f"{v} {k}" for k, v in f["breakdown"].items() if v)},
                 {"name": "Sign", "minutes": minutes(sign.get(uid, []), tz), "detail": "Agreements sent for signing"}]},
             "done": t["done"],
             "incorrect": [f'{l["name"]} was contacted late ({hm(l["first_touch"])}, more than 24 hours after it arrived).' for l in r["late"][:5]],
             "pending": [{"name": l["name"], "source": l["source"], "arrived": l["created"].strftime("%d %b %I:%M %p"), "id": l["id"]}
                         for l in sorted(r["pending"], key=lambda x: x["created"])][:15],
             "overdue_items": [{"subject": x.get("Subject", "Task"), "due": x.get("Due_Date"), "days": "", "id": x["id"], "module": "Tasks"} for x in f["open_tasks"]][:10]}
        d["tips"] = t["tips"] + ([] if any("24 hours" in x for x in t["tips"]) else ["Please contact every lead created or assigned to you within 24 hours."])
        html = EE.staff_email(d)
        prefix = f'⚠️ {r["label"]} – ' if r["status"].startswith("w") else ""
        cc = cfg["ludhiana_staff_cc"] if u["branch"] == "ludhiana" else None
        if lvl >= 3 and r["status"].startswith("w"):
            print("Level 3+ – NOT sent (draft for Mannveer):", u["full_name"]); open(os.path.join(OUT, f"DRAFT_{uid}.html"), "w").write(html)
        else:
            send(z, cfg, f"staff:{office}:{day}:{uid}", u["email"], f'{prefix}Daily CRM Report – {u["full_name"]} – {label(day)}', html, cc, args)
        if not args.dry:
            strike[uid] = r["state"]
            hist.append({"day": day, "user": u["full_name"], "result": r["label"], "misses": [m["id"] for m in r["misses"]]})
    if not args.dry:
        S.save("strike_log.json", strike); S.save("strike_history.json", hist[-3000:])
    run_branch(args, cfg, z, office, day, results, att)

def run_branch(args, cfg, z, office, day, results, att):
    o = cfg["offices"][office]
    dd = datetime.strptime(day, "%Y-%m-%d").date()
    first = dd.replace(day=1)
    deals = z.coql(f"select Deal_Name, Counselor_Owner, Date_Confirmation from Deals where (Date_Confirmation between '{first}' and '{day}' and Initial_Payment_Confirmation = 'Yes')")
    last = dd.replace(day=calendar.monthrange(dd.year, dd.month)[1])
    wd = lambda a, b: sum(1 for i in range((b - a).days + 1) if (a + timedelta(i)).weekday() != 6 and (a + timedelta(i)).isoformat() not in o.get("holidays", []))
    total, done_days = wd(first, last), wd(first, dd)
    left = max(0, total - done_days)
    for br in sorted({r["user"]["branch"] for r in results.values()}):
        m = cfg["branch_managers"][br]
        rs = [r for r in results.values() if r["user"]["branch"] == br]
        ids = {r["user"]["id"] for r in rs}
        mine = [x for x in deals if (x.get("Counselor_Owner") or {}).get("id") in ids]
        mtd = len(mine); dayr = sum(1 for x in mine if x["Date_Confirmation"] == day)
        need = math.ceil((m["target"] - mtd) / left) if left and mtd < m["target"] else 0
        rows, unc, ovl = [], [], []
        for r in rs:
            u, f = r["user"], r["f"]
            um = sum(1 for x in mine if x["Counselor_Owner"]["id"] == u["id"])
            st = "absent" if not r["present"] else ("new" if r["status"] == "new" else (r["status"] if r["status"].startswith("w") else ("top" if len(f["retained"]) >= 2 else "ok" if r["status"] in ("ok", "relief") else "rem")))
            rows.append({"name": u["full_name"], "role": u["role"], "leads_in": len(f["leads_in"]), "contacted": len(f["leads_in"]) - sum(1 for l in r["pending"] if l["id"] in {x["id"] for x in f["leads_in"]}),
                         "calls": len(f["made"]), "notes": len(f["notes"]), "pending": len(r["pending"]), "overdue": len(f["open_tasks"]) + len(f["open_calls"]),
                         "converted": len(f["deals"]), "retained": len(f["retained"]), "mtd_retained": um, "status": st})
            unc += [{"name": l["name"], "detail": f'{u["first_name"]} · arrived {l["created"].strftime("%d %b")}', "module": "Leads", "id": l["id"], "risk": True} for l in r["pending"][:5]]
            ovl += [{"name": t.get("Subject", "Task"), "detail": f'{u["first_name"]} · due {t.get("Due_Date")}', "module": "Tasks", "id": t["id"], "risk": True} for t in f["open_tasks"][:3]]
        team = {k: sum(x[k] for x in rows) for k in ("leads_in", "contacted", "calls", "overdue", "converted")}
        team.update(missed_calls=0, followups_done=sum(len(r["f"]["sched"]) for r in rs), followups_pending=0, meetings=0)
        d = {"manager_first": m["first"], "branch": br.replace("_", " ").title(), "tz_label": o["tz_label"], "date_label": label(day),
             "month_label": dd.strftime("%B %Y"), "target": m["target"], "mtd_retained": mtd, "day_retained": dayr, "days_left": left,
             "needed_per_day": need, "on_pace": mtd >= m["target"] * done_days / max(1, total), "team": team, "rows": rows,
             "retained_list": [{"name": x["Deal_Name"], "detail": x["Counselor_Owner"]["name"], "module": "Deals", "id": x["id"]} for x in mine if x["Date_Confirmation"] == day],
             "top": [x["name"] for x in sorted(rows, key=lambda x: -x["retained"])[:3] if x["retained"]],
             "completed": [], "not_completed": [], "uncontacted": unc[:8], "overdue_list": ovl[:8], "at_risk_deals": [],
             "absent": [r["user"]["full_name"] for r in rs if not r["present"]],
             "actions": [f"Retain {need} per day to reach {m['target']} this month." if need else "Target reached – keep the pace.",
                         "Make sure every new lead is contacted within 24 hours."],
             "support": [x["name"] for x in rows if x["status"].startswith("w")]}
        send(z, cfg, f"branch:{br}:{day}", m["to"], f'Branch Manager Daily Report – {d["branch"]} – {label(day)}',
             EX.branch_email(d), ",".join(cfg["branch_report_cc"]), args)

# ------------------------------------------------------------------ 3 PM REMINDER
def run_reminder(args, cfg, z):
    office = args.office
    if is_holiday_today(cfg, office):
        print("Holiday – nothing sent"); return
    o = cfg["offices"][office]; tz = o["tz"]
    now = datetime.now(ZoneInfo(tz)); today = now.date().isoformat()
    users = D.staff(z, cfg, office)
    att = D.attendance(z, cfg, today, users)
    facts = D.collect(z, cfg, office, today, users)
    log = S.load("three_pm_log.json", {})
    log.setdefault(today, {})[office] = {}
    for u in users:
        uid, f = u["id"], facts[u["id"]]
        if att.get(uid) in ("Leave", "Holiday", "Weekend"):
            continue
        grace = cfg.get("grace_until", {}).get(uid, "") >= today
        pend = sorted([l for l in f["leads"] if l["first_touch"] is None], key=lambda x: x["created"])
        risk = lambda l: (not grace) and l["created"].date() < now.date()
        items = [{"name": l["name"], "detail": f'arrived {l["created"].strftime("%d %b %I:%M %p")}', "module": "Leads", "id": l["id"], "risk": risk(l)} for l in pend]
        otasks = [{"name": t.get("Subject", "Task"), "detail": f'due {t.get("Due_Date")}', "module": "Tasks", "id": t["id"], "risk": not grace} for t in f["open_tasks"] if (t.get("Due_Date") or "9") < today]
        ocalls = [{"name": (c.get("What_Id") or {}).get("name", "Call"), "detail": f'scheduled {(c.get("Call_Start_Time") or "")[:10]}', "module": "Calls", "id": c["id"], "risk": not grace} for c in f["open_calls"]]
        d = {"user_id": uid, "full_name": u["full_name"], "first_name": u["first_name"], "email": u["email"], "office": office, "tz": o["tz_label"],
             "time_label": f'3:00 PM {o["tz_label"]}', "date_label": label(today), "grace": grace, "grace_until": cfg.get("grace_until", {}).get(uid, ""),
             "counts": {"pending_leads": len(items), "overdue_calls": len(ocalls), "overdue_tasks": len(otasks), "due_today": 0, "meetings": 0, "missed_calls": 0},
             "risk_count": sum(1 for x in items + otasks + ocalls if x["risk"]), "leads": items[:15], "overdue_calls": ocalls[:10], "overdue_tasks": otasks[:10],
             "due_today": [], "missed_calls": [], "meetings": [], "backlog_count": 0, "backlog": []}
        html = EX.reminder_email(d)
        warn = ('<div style="background:#FDF2F2;border-left:5px solid #C8102E;padding:12px;font:bold 13px Arial;color:#C8102E">'
                'Everything listed below must be cleared TODAY. Any item from this reminder that is still not done at the end of today '
                'will count as a warning in tomorrow\'s report.<br><span style="font-weight:400;color:#2B2B2B">Please contact every lead created or assigned to you within 24 hours.</span></div>')
        html = html.replace("<tr><td class=\"px\" style=\"padding:22px", f'<tr><td class="px" style="padding:12px 28px 0">{warn}</td></tr><tr><td class="px" style="padding:22px', 1)
        cc = cfg["ludhiana_staff_cc"] if u["branch"] == "ludhiana" else None
        send(z, cfg, f"reminder:{office}:{today}:{uid}", u["email"], f'Pending Activities – 3 PM Reminder – {u["full_name"]} – {label(today)}', html, cc, args)
        log[today][office][uid] = [x["id"] for x in items + otasks + ocalls]
    if not args.dry:
        keep = sorted(log)[-14:]
        S.save("three_pm_log.json", {k: log[k] for k in keep})

# ------------------------------------------------------------------ 7 AM PREVIEW
def run_preview(args, cfg, z):
    office = "india"
    if is_holiday_today(cfg, office):
        print("Holiday – no preview"); return
    o = cfg["offices"][office]
    day = args.day or D.report_day(cfg, office)
    users = D.staff(z, cfg, office)
    att = D.attendance(z, cfg, day, users)
    facts = D.collect(z, cfg, office, day, users)
    strike = S.load("strike_log.json", {})
    log3 = S.load("three_pm_log.json", {}).get(day, {}).get(office)
    warn, rem, other = [], [], []
    for u in users:
        uid = u["id"]
        logged = set(log3[uid]) if log3 and uid in log3 else (set() if log3 else None)
        misses = R.serious_misses(cfg, office, day, facts[uid], logged, set(o.get("holidays", [])))
        old = (strike.get(uid) or {}).get("level", 0)
        st, status, lab, note = R.decide(cfg, uid, day, strike.get(uid), misses, att.get(uid) in ("Present", "Not found", "Unknown"))
        links = "<br>".join(f'<a href="{EX.url(m["module"], m["id"])}">{m["name"]}</a> – {m["detail"]}' for m in misses[:8])
        if status.startswith("w"):
            warn.append(f'<tr><td><b>{u["full_name"]}</b><br><small>{u["branch"].title()}</small></td><td>{R.LEVEL_TXT.get(old, old)} → <b>{lab}</b></td><td>{links}</td></tr>')
        elif status == "rem":
            rem.append(f'<tr><td>{u["full_name"]}</td><td>{note}</td><td>{links}</td></tr>')
        else:
            other.append(f'{u["full_name"]} ({lab.lower()})')
    css = 'style="width:100%;border-collapse:collapse;font:13px Arial" border="1" cellpadding="6"'
    html = (f'<div style="font:14px Arial;max-width:640px"><h3 style="color:#8A0F17">Warning preview – India – report day {label(day)}</h3>'
            f'<p><b>At ~9:44 AM today: {len(warn)} warning(s) and {len(rem)} reminder(s).</b></p>'
            f'<h4>Will get a WARNING</h4><table {css}>{"".join(warn) or "<tr><td>Nobody</td></tr>"}</table>'
            f'<h4>Reminder only</h4><table {css}>{"".join(rem) or "<tr><td>Nobody</td></tr>"}</table>'
            f'<h4>Clean / grace / absent</h4><p>{", ".join(other)}</p>'
            f'<p style="color:#5F6670;font-size:12px">Preview from live CRM data. Reply to change anything before 9:30 AM.</p></div>')
    send(z, cfg, f"preview:{day}", cfg["test_to"], f"Warning preview – India – report day {label(day)}", html, None, args)

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=["staff", "reminder", "preview"])
    ap.add_argument("--office", default="india", choices=["india", "canada"])
    ap.add_argument("--day"); ap.add_argument("--dry", action="store_true"); ap.add_argument("--force", action="store_true")
    ap.add_argument("--window", help="only run if local hour is in this range, e.g. 9-10 (for DST-safe cron)")
    args = ap.parse_args()
    cfg = cfg_load()
    if args.window:
        lo, hi = map(int, args.window.split("-"))
        h = datetime.now(ZoneInfo(cfg["offices"][args.office]["tz"])).hour
        if not lo <= h <= hi:
            print(f"Outside local window {args.window} (hour {h}) – skip"); sys.exit(0)
    z = Zoho(cfg)
    {"staff": run_staff, "reminder": run_reminder, "preview": run_preview}[args.mode](args, cfg, z)
