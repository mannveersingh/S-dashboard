"""Copy Zoho data into Supabase (READ-ONLY on Zoho).

Run:  python -m workers.sync.sync              # normal 15-minute incremental run
      python -m workers.sync.sync --backfill 2026-10-01   # first fill from a date
      python -m workers.sync.sync --dry        # read Zoho, print counts, write nothing

Env: ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET, ZOHO_REFRESH_TOKEN, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
"""
import argparse, os, sys, traceback
from datetime import datetime, timedelta, timezone
from workers.common.zoho import Zoho
from workers.common.supa import Supa

UTC = timezone.utc
OVERLAP = timedelta(minutes=20)          # re-read a little to never miss a change
WINDOW = timedelta(days=int(os.environ.get("WINDOW_DAYS", "3")))   # chunk size for big backfills (COQL paging limits)

# ---- who is who
KARNAL = {"1126240000016912014", "1126240000009158005", "1126240000010037001"}   # Gurpreet Sethi, Amanpreet Kaur, Anjli
IN_SCOPE_ROLES = {"Counselor", "OTC Department", "Manager Canada Team", "Sales Canada Team", "Sales and Filings Coordinator"}
OUT_OF_SCOPE = {"1126240000010037001", "1126240000001596001", "1126240000003225001"}  # Anjli, Reema, Ujjala

# ---- Zoho module -> (table, fields, row mapper)
def _id(x):
    return (x or {}).get("id") if isinstance(x, dict) else None

def _dur(c):
    if c.get("Call_Duration_in_seconds") is not None:
        return int(c["Call_Duration_in_seconds"])
    d = c.get("Call_Duration") or ""
    try:
        p = [int(x) for x in d.split(":")]
        return p[0] * 60 + p[1] if len(p) == 2 else p[0] * 3600 + p[1] * 60 + p[2]
    except Exception:
        return 0

MODULES = {
    "Leads": ("leads", "Full_Name, Email, Phone, Mobile, Country, Owner, Created_By, Modified_By, Lead_Source, Lead_Status, Created_Time, Modified_Time, "
                       "Lead_Type, Office_Location",
              lambda r: {"id": r["id"], "full_name": r.get("Full_Name"), "email": r.get("Email"), "phone": r.get("Phone"),
                         "mobile": r.get("Mobile"), "country": r.get("Country"), "owner_id": _id(r.get("Owner")),
                         "created_by_id": _id(r.get("Created_By")), "modified_by_id": _id(r.get("Modified_By")),
                         "lead_source": r.get("Lead_Source"), "lead_status": r.get("Lead_Status"),
                         "created_time": r.get("Created_Time"), "modified_time": r.get("Modified_Time"),
                         "lead_type": r.get("Lead_Type"), "office_location": r.get("Office_Location")}),
    "Calls": ("calls", "Subject, Owner, Created_By, Call_Type, Outgoing_Call_Status, Call_Start_Time, Call_Duration, "
                       "Call_Duration_in_seconds, What_Id, $se_module, Created_Time, Modified_Time, Description, Who_Id",
              lambda r: {"id": r["id"], "subject": r.get("Subject"), "owner_id": _id(r.get("Owner")),
                         "created_by_id": _id(r.get("Created_By")), "call_type": r.get("Call_Type"),
                         "call_status": r.get("Outgoing_Call_Status"), "call_start_time": r.get("Call_Start_Time"),
                         "duration_sec": _dur(r), "what_id": _id(r.get("What_Id")), "se_module": r.get("$se_module"),
                         "created_time": r.get("Created_Time"), "modified_time": r.get("Modified_Time"),
                         "description": r.get("Description"), "who_id": _id(r.get("Who_Id"))}),
    "Tasks": ("tasks", "Subject, Owner, Created_By, Status, Priority, Due_Date, Closed_Time, What_Id, $se_module, Created_Time, Modified_Time, Who_Id",
              lambda r: {"id": r["id"], "subject": r.get("Subject"), "owner_id": _id(r.get("Owner")),
                         "created_by_id": _id(r.get("Created_By")), "status": r.get("Status"), "priority": r.get("Priority"),
                         "due_date": r.get("Due_Date"), "closed_time": r.get("Closed_Time"), "what_id": _id(r.get("What_Id")),
                         "se_module": r.get("$se_module"), "created_time": r.get("Created_Time"), "modified_time": r.get("Modified_Time"),
                         "who_id": _id(r.get("Who_Id"))}),
    "Notes": ("notes", "Created_By, Parent_Id, Created_Time, Modified_Time, Note_Content",
              lambda r: {"id": r["id"], "created_by_id": _id(r.get("Created_By")), "parent_id": _id(r.get("Parent_Id")),
                         "parent_module": ((r.get("Parent_Id") or {}).get("module") or {}).get("api_name"),
                         "created_time": r.get("Created_Time"), "modified_time": r.get("Modified_Time"),
                         "note_content": r.get("Note_Content")}),
    "Deals": ("deals", "Deal_Name, Owner, Counselor_Owner, Created_By, Modified_By, Stage, Amount, Date_Confirmation, "
                       "Initial_Payment_Confirmation, Created_Time, Modified_Time, Visa_Type, Visa_Category, Location, Office_Location, "
                       "Pipeline, Payment_Currency, Full_Payment3, Initial_Payment2, Second_Payment2, Second_Payment_Confermation, "
                       "Other_Payment_Amount1, Other_Payment_Confirmation, Reason_For_Loss__s, Retained_Date, Retained, Payment_Mode, "
                       "SP_2_Inst, SP_1_Inst_Confermation, SP_3_Inst, SP_2_Inst_Confermation, SP_4_Inst, SP_3_Inst_Confermation, "
                       "Contact_Name, Group_Code, Initial_Payment_Request, Reason_of_loss, NOC_Balance, Second_Payment_Date_Confirmation",
              lambda r: {"id": r["id"], "deal_name": r.get("Deal_Name"), "owner_id": _id(r.get("Owner")),
                         "counselor_owner_id": _id(r.get("Counselor_Owner")), "created_by_id": _id(r.get("Created_By")),
                         "modified_by_id": _id(r.get("Modified_By")), "stage": r.get("Stage"), "amount": r.get("Amount"),
                         "date_confirmation": r.get("Date_Confirmation"), "initial_payment": r.get("Initial_Payment_Confirmation"),
                         "created_time": r.get("Created_Time"), "modified_time": r.get("Modified_Time"),
                         "visa_type": r.get("Visa_Type"), "visa_category": r.get("Visa_Category"), "visa_country": r.get("Location"),
                         "office_location": r.get("Office_Location"), "pipeline": r.get("Pipeline"), "currency": r.get("Payment_Currency"),
                         "full_payment": r.get("Full_Payment3"), "initial_amount": r.get("Initial_Payment2"),
                         "second_amount": r.get("Second_Payment2"), "second_payment_conf": r.get("Second_Payment_Confermation"),
                         "other_amount": r.get("Other_Payment_Amount1"), "other_payment_conf": r.get("Other_Payment_Confirmation"),
                         "reason_for_loss": r.get("Reason_For_Loss__s"), "retained_date": r.get("Retained_Date"), "retained": r.get("Retained"),
                         "payment_mode": r.get("Payment_Mode"), "sp2": r.get("SP_2_Inst"), "sp2_conf": r.get("SP_1_Inst_Confermation"),
                         "sp3": r.get("SP_3_Inst"), "sp3_conf": r.get("SP_2_Inst_Confermation"),
                         "sp4": r.get("SP_4_Inst"), "sp4_conf": r.get("SP_3_Inst_Confermation"),
                         "contact_id": _id(r.get("Contact_Name")), "group_code": r.get("Group_Code"),
                         "initial_payment_request": r.get("Initial_Payment_Request"), "reason_of_loss": r.get("Reason_of_loss"),
                         "noc_balance": r.get("NOC_Balance"), "second_payment_date": r.get("Second_Payment_Date_Confirmation")}),
    # 23 Dec 2026 (Mannveer): everything the emails read from Zoho – client contacts and meetings too
    "Contacts": ("contacts", "Full_Name, Email, Phone, Mobile, Owner, Created_By, Created_Time, Modified_Time",
                 lambda r: {"id": r["id"], "full_name": r.get("Full_Name"), "email": r.get("Email"), "phone": r.get("Phone"),
                            "mobile": r.get("Mobile"), "owner_id": _id(r.get("Owner")), "created_by_id": _id(r.get("Created_By")),
                            "created_time": r.get("Created_Time"), "modified_time": r.get("Modified_Time")}),
    "Events": ("meetings", "Event_Title, Owner, Created_By, Start_DateTime, End_DateTime, What_Id, Who_Id, $se_module, Created_Time, Modified_Time",
               lambda r: {"id": r["id"], "subject": r.get("Event_Title"), "owner_id": _id(r.get("Owner")),
                          "created_by_id": _id(r.get("Created_By")), "start_time": r.get("Start_DateTime"), "end_time": r.get("End_DateTime"),
                          "what_id": _id(r.get("What_Id")), "who_id": _id(r.get("Who_Id")), "se_module": r.get("$se_module"),
                          "created_time": r.get("Created_Time"), "modified_time": r.get("Modified_Time")}),
}
LABEL = {"Leads": "lead", "Calls": "call", "Tasks": "task", "Notes": "note", "Deals": "deal", "Contacts": "contact", "Events": "meeting"}

def zt(dt):
    return dt.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%S+00:00")

def parse(s):
    return datetime.fromisoformat(s) if s else None

# ---------------------------------------------------------------- staff
def sync_staff(z, s, dry):
    teams = {t["role_name"]: t for t in s.select("teams")}
    rows = []
    for u in z.users("AllUsers"):          # also deactivated users → status 'disabled' (23 Dec 2026)
        role = (u.get("role") or {}).get("name", "")
        t = teams.get(role, {"team": "Other", "office": "India"})
        office = "Canada" if "Canada" in role else t["office"]
        branch = "surrey" if office == "Canada" else ("karnal" if u["id"] in KARNAL else "ludhiana")
        rows.append({"id": u["id"], "full_name": (u.get("full_name") or "").strip(" ."), "email": (u.get("email") or "").lower(),
                     "role_id": (u.get("role") or {}).get("id"), "role_name": role,
                     "profile_name": (u.get("profile") or {}).get("name"), "team": t["team"], "office": office,
                     "branch": branch, "tz": "America/Vancouver" if office == "Canada" else "Asia/Kolkata",
                     "status": u.get("status"), "in_scope": role in IN_SCOPE_ROLES and u["id"] not in OUT_OF_SCOPE,
                     "updated_at": datetime.now(UTC).isoformat()})
    if not dry:
        s.upsert("staff", rows)
    return len(rows)

# ---------------------------------------------------------------- CRM modules
def sync_module(z, s, mod, start, end, dry, events):
    table, fields, mapper = MODULES[mod]
    total, a = 0, start
    while a < end:
        b = min(a + WINDOW, end)
        q = f"select {fields} from {mod} where (Modified_Time >= '{zt(a)}' and Modified_Time <= '{zt(b)}') order by Modified_Time asc"
        rows = [mapper(r) for r in z.coql(q)]
        if rows and not dry:
            s.upsert(table, rows)
        for r in rows:   # new records in this run -> live feed
            ct = parse(r.get("created_time"))
            if ct and ct >= start + OVERLAP:
                staff = r.get("owner_id") if mod == "Calls" else (r.get("created_by_id") or r.get("owner_id"))
                events.append({"module": table, "record_id": r["id"], "staff_id": staff, "action": "created",
                               "label": f'New {LABEL[mod]}: ' + (r.get("full_name") or r.get("subject") or r.get("deal_name") or "")[:80],
                               "at": r.get("created_time")})
        total += len(rows); a = b
    return total

def refresh_open_calls(z, s, dry):
    """Zoho flips Scheduled -> Overdue without always changing Modified_Time, so re-read open calls."""
    table, fields, mapper = MODULES["Calls"]
    rows = [mapper(r) for r in z.coql(f"select {fields} from Calls where Outgoing_Call_Status in ('Scheduled','Overdue')")]
    if rows and not dry:
        s.upsert(table, rows)
    return len(rows)

# ---------------------------------------------------------------- People + Sign
def sync_attendance(z, s, dry):
    out = []
    for back in (0, 1):
        day = (datetime.now(UTC) + timedelta(hours=5, minutes=30) - timedelta(days=back)).date().isoformat()
        try:
            att = z.attendance(day)
        except Exception as e:
            print("attendance skipped:", e); return 0
        for email, det in att.items():
            if not email:
                continue
            first = det.get("FirstIn")
            out.append({"email": email, "day": day, "first_in": first, "last_out": det.get("LastOut"),
                        "total_hours": det.get("TotalHours") or det.get("WorkingHours"),
                        "status": "Present" if first not in (None, "", "-") else det.get("Status"), "raw": det})
    if out and not dry:
        s.upsert("attendance", out, on_conflict="email,day")
    return len(out)

def sync_sign(z, s, dry):
    end = datetime.now(UTC); start = end - timedelta(days=3)
    try:
        reqs = z.sign_requests(int(start.timestamp() * 1000), int(end.timestamp() * 1000))
    except Exception as e:
        print("sign skipped:", e); return 0
    rows = [{"id": str(r.get("request_id")), "name": r.get("request_name"),
             "owner_email": ((r.get("owner") or {}).get("owner_email") or r.get("owner_email") or "").lower(),
             "status": r.get("request_status"),
             "created_time": datetime.fromtimestamp(int(r["created_time"]) / 1000, UTC).isoformat()} for r in reqs]
    if rows and not dry:
        s.upsert("sign_requests", rows)
    return len(rows)

# ---------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--backfill", help="yyyy-mm-dd: re-read everything modified since this date")
    ap.add_argument("--dry", action="store_true")
    ap.add_argument("--modules", default="", help="comma list, e.g. Leads (default: all)")
    ap.add_argument("--source", default=os.environ.get("SYNC_SOURCE", "manual"))
    a = ap.parse_args()
    z, s = Zoho(), Supa()
    if not a.dry and os.environ.get("ZOHO_CLIENT_ID") and os.environ.get("ZOHO_CLIENT_SECRET"):
        s.upsert("app_secrets", [{"name": "zoho_client_id", "value": os.environ["ZOHO_CLIENT_ID"]},
                                 {"name": "zoho_client_secret", "value": os.environ["ZOHO_CLIENT_SECRET"]}], on_conflict="name")
    now = datetime.now(UTC)
    run = None if a.dry else s.insert("sync_runs", {"source": a.source}, returning=True)
    counts, events, errors = {}, [], []
    state = {r["module"]: r for r in s.select("sync_state")}
    try:
        counts["staff"] = sync_staff(z, s, a.dry)
    except Exception as e:
        errors.append(f"staff: {e}")
    mods = [m.strip() for m in a.modules.split(",") if m.strip()] or list(MODULES)
    for mod in mods:
        if a.backfill:
            start = datetime.fromisoformat(a.backfill).replace(tzinfo=UTC)
        elif state.get(mod, {}).get("cursor"):
            start = parse(state[mod]["cursor"]) - OVERLAP
        else:
            start = now - timedelta(days=int(os.environ.get("FIRST_RUN_DAYS", "60")))
        first = not state.get(mod, {}).get("cursor")
        try:
            n = sync_module(z, s, mod, start, now, a.dry, [] if first else events)
            counts[mod] = n
            if not a.dry:
                s.upsert("sync_state", [{"module": mod, "cursor": now.isoformat(), "last_run": now.isoformat(),
                                         "last_rows": n, "last_error": None}], on_conflict="module")
        except Exception as e:
            errors.append(f"{mod}: {e}")
            if not a.dry:
                s.upsert("sync_state", [{"module": mod, "last_run": now.isoformat(), "last_error": str(e)[:500]}], on_conflict="module")
    if not a.dry:
        try:
            counts["first_touch"] = s.rpc("refresh_first_touch", {"p_since": "2000-01-01" if a.backfill else (now - timedelta(days=45)).isoformat()})
        except Exception as e:
            errors.append(f"first_touch: {e}")
    # attendance is synced by the in-database job (supabase/functions/zoho-sync), which keeps no GPS data
    for name, fn in (("open_calls", refresh_open_calls), ("sign", sync_sign)):
        try:
            counts[name] = fn(z, s, a.dry)
        except Exception as e:
            errors.append(f"{name}: {e}")
    if events and not a.dry and not a.backfill:
        for e in events[-300:]:
            s.insert("live_events", e)
    print("counts:", counts)
    if errors:
        print("errors:", *errors, sep="\n  ")
    if run:
        s.update("sync_runs", {"id": run["id"]}, {"finished_at": datetime.now(UTC).isoformat(), "ok": not errors,
                                                   "rows": counts, "error": "\n".join(errors)[:2000] or None})
    sys.exit(1 if errors and len(errors) >= len(MODULES) else 0)

if __name__ == "__main__":
    main()
