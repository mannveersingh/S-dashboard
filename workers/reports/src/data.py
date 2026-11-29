"""Collect everything one report needs from Zoho, for one office and one report day."""
from datetime import datetime, timedelta, time as dtime
from zoneinfo import ZoneInfo

def P(s):
    """Parse Zoho ISO datetime (with offset)."""
    return datetime.fromisoformat(s) if s else None

def day_window(tz, day):
    z = ZoneInfo(tz)
    d = datetime.strptime(day, "%Y-%m-%d")
    a = datetime.combine(d, dtime(0, 0, 0), z)
    b = datetime.combine(d, dtime(23, 59, 59), z)
    return a, b

def iso(dt):
    return dt.isoformat(timespec="seconds")

def report_day(cfg, office, today=None):
    """Previous calendar day in the office time zone; Monday -> Saturday; skip holidays."""
    o = cfg["offices"][office]
    now = today or datetime.now(ZoneInfo(o["tz"]))
    d = (now - timedelta(days=1)).date()
    while d.weekday() == 6 or d.isoformat() in o.get("holidays", []):
        d -= timedelta(days=1)
    return d.isoformat()

def branch_of(cfg, office, uid):
    if office == "canada":
        return "surrey_canada"
    return "karnal" if uid in cfg["branches"]["karnal"] else "ludhiana"

def staff(z, cfg, office):
    o = cfg["offices"][office]
    out = []
    for u in z.users():
        rid = (u.get("role") or {}).get("id")
        if rid not in o["roles"] or u["id"] in cfg["out_of_scope_users"] or u.get("status") != "active":
            continue
        out.append({"id": u["id"], "full_name": u.get("full_name", "").strip(" ."), "first_name": (u.get("first_name") or u.get("full_name", "")).split()[0],
                    "email": (u.get("email") or "").lower(), "role": (u.get("role") or {}).get("name", ""),
                    "branch": branch_of(cfg, office, u["id"])})
    return sorted(out, key=lambda s: (s["branch"], s["full_name"]))

def collect(z, cfg, office, day, users):
    """Per-user facts for the report day + live pending state."""
    o = cfg["offices"][office]; tz = o["tz"]
    a, b = day_window(tz, day)
    A, B = iso(a), iso(b)
    ws = datetime.combine(datetime.strptime(cfg["rules"]["warning_window_start"], "%Y-%m-%d"), dtime(0), ZoneInfo(tz))
    res = {}
    for u in users:
        uid = u["id"]
        q = lambda s: z.coql(s.replace("{U}", uid).replace("{A}", A).replace("{B}", B))
        leads_in = q("select Full_Name, Created_Time, Lead_Source from Leads where (Owner = '{U}' and Created_Time between '{A}' and '{B}')")
        leads_new = q("select Created_Time from Leads where (Created_By = '{U}' and Created_Time between '{A}' and '{B}')")
        leads_mod = q("select Modified_Time from Leads where (Modified_By = '{U}' and Modified_Time between '{A}' and '{B}')")
        notes = q("select Created_Time, Parent_Id from Notes where (Created_By = '{U}' and Created_Time between '{A}' and '{B}')")
        calls = q("select Created_Time, Call_Start_Time, Call_Duration, Call_Type, Outgoing_Call_Status, What_Id from Calls where (Created_By = '{U}' and Created_Time between '{A}' and '{B}')")
        tasks = q("select Created_Time from Tasks where (Created_By = '{U}' and Created_Time between '{A}' and '{B}')")
        deals = q("select Deal_Name, Created_Time from Deals where (Created_By = '{U}' and Created_Time between '{A}' and '{B}')")
        dmod = q("select Modified_Time from Deals where (Modified_By = '{U}' and Modified_Time between '{A}' and '{B}')")
        retained = q("select Deal_Name from Deals where (Counselor_Owner = '{U}' and Date_Confirmation = '" + day + "' and Initial_Payment_Confirmation = 'Yes')")
        made = [c for c in calls if c.get("Call_Duration") and c.get("Call_Type") != "Missed" and c.get("Outgoing_Call_Status") != "Cancelled"]
        sched = [c for c in calls if not c.get("Call_Duration") and c.get("Outgoing_Call_Status") == "Scheduled"]
        crm_events = [P(x["Created_Time"]) for x in leads_new + notes + calls + tasks + deals] + \
                     [P(x["Modified_Time"]) for x in leads_mod + dmod]
        # warning-window leads owned now, with first touch time
        owned = q("select Full_Name, Created_Time, Lead_Source from Leads where (Owner = '{U}' and Created_Time >= '" + iso(ws) + "')")
        ids = [l["id"] for l in owned]
        touch = {}
        if ids:
            for c in z.coql_in("select What_Id, Created_Time, Outgoing_Call_Status from Calls where What_Id in ({ids})", ids):
                if c.get("Outgoing_Call_Status") == "Cancelled" or not c.get("What_Id"):
                    continue
                k, t = c["What_Id"]["id"], P(c["Created_Time"])
                touch[k] = min(touch.get(k, t), t)
            for n in z.coql_in("select Parent_Id, Created_Time from Notes where Parent_Id in ({ids})", ids):
                k, t = (n.get("Parent_Id") or {}).get("id"), P(n["Created_Time"])
                if k:
                    touch[k] = min(touch.get(k, t), t)
        leads = [{"id": l["id"], "name": l.get("Full_Name") or "Lead", "source": l.get("Lead_Source") or "",
                  "created": P(l["Created_Time"]), "first_touch": touch.get(l["id"])} for l in owned]
        # open tasks / scheduled calls due in the warning window
        open_tasks = q("select Subject, Due_Date, Status, What_Id from Tasks where (Owner = '{U}' and Due_Date >= '" + cfg["rules"]["warning_window_start"] + "' and Status not in ('Completed'))")
        open_calls = q("select Call_Start_Time, Outgoing_Call_Status, What_Id from Calls where (Owner = '{U}' and Outgoing_Call_Status = 'Overdue')")
        res[uid] = {"user": u, "leads_in": leads_in, "leads_new": leads_new, "notes": notes, "made": made, "sched": sched,
                    "tasks_created": tasks, "deals": deals, "retained": retained, "crm_events": [e for e in crm_events if e],
                    "leads": leads, "open_tasks": open_tasks, "open_calls": open_calls,
                    "breakdown": {"lead updates": len(leads_mod), "leads created": len(leads_new), "notes": len(notes),
                                  "calls": len(calls), "tasks": len(tasks), "deal updates": len(dmod)}}
    # drop activities whose lead is now owned by Reema (runbook 4a)
    what = {i.get("What_Id", {}).get("id") for r in res.values() for i in r["open_tasks"] + r["open_calls"] if i.get("What_Id")}
    what.discard(None)
    if what:
        reema = {l["id"] for l in z.coql_in("select Owner from Leads where id in ({ids})", list(what))
                 if (l.get("Owner") or {}).get("id") == cfg["reema_user_id"]}
        for r in res.values():
            r["open_tasks"] = [t for t in r["open_tasks"] if (t.get("What_Id") or {}).get("id") not in reema]
            r["open_calls"] = [c for c in r["open_calls"] if (c.get("What_Id") or {}).get("id") not in reema]
    return res

def sign_times(z, cfg, office, day, users):
    """{user_id: [datetime,...]} of Zoho Sign requests sent on the report day."""
    a, b = day_window(cfg["offices"][office]["tz"], day)
    try:
        reqs = z.sign_requests(int(a.timestamp() * 1000), int(b.timestamp() * 1000))
    except Exception as e:
        print("Sign skipped:", e); return {}
    by_local = {}
    for u in users:
        by_local[u["email"].split("@")[0]] = u["id"]
    out = {}
    tz = ZoneInfo(cfg["offices"][office]["tz"])
    for r in reqs:
        local = (r.get("owner", {}).get("owner_email") or "").lower().split("@")[0]
        if local in by_local:
            out.setdefault(by_local[local], []).append(datetime.fromtimestamp(int(r["created_time"]) / 1000, tz))
    return out

def attendance(z, cfg, day, users):
    try:
        att = z.attendance(day)
    except Exception as e:
        print("Attendance skipped:", e); return {u["id"]: "Unknown" for u in users}
    out = {}
    for u in users:
        det = att.get(u["email"])
        if not det:
            out[u["id"]] = "Not found"
        elif det.get("FirstIn") not in (None, "-", ""):
            out[u["id"]] = "Present"
        else:
            out[u["id"]] = det.get("Status", "Unknown")
    return out
