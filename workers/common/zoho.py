"""Thin Zoho API clients (India data centre). Read-only for CRM / People / Sign; Mail = send only.
Credentials come from environment variables (GitHub Secrets):
  ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET, ZOHO_REFRESH_TOKEN
Scopes needed on the Self Client:
  ZohoCRM.coql.READ,ZohoCRM.modules.READ,ZohoCRM.users.READ,
  ZohoPeople.attendance.READ,ZohoSign.documents.READ,ZohoMail.messages.CREATE,ZohoMail.messages.READ
"""
import os, time, json, requests

class Zoho:
    DEFAULTS = {"accounts_url": "https://accounts.zoho.in", "crm_api": "https://www.zohoapis.in/crm/v8",
                "people_api": "https://people.zoho.in", "sign_api": "https://sign.zoho.in/api/v1",
                "mail_api": "https://mail.zoho.in/api", "mail_account_id": "4729951000000002002",
                "from_address": "mannveer@surreyic.com"}

    def __init__(self, cfg=None):
        self.c = {**self.DEFAULTS, **((cfg or {}).get("zoho") or {})}
        self._tok, self._exp = None, 0

    # ---------------- auth
    # ---------------- refresh token: env secret, else saved in Supabase, else swap ZOHO_GRANT_CODE once
    def _sb(self, method, params=None, body=None):
        url, key = os.environ.get("SUPABASE_URL"), os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
        if not (url and key):
            return None
        h = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json",
             "Prefer": "resolution=merge-duplicates,return=minimal"}
        r = requests.request(method, url.rstrip("/") + "/rest/v1/app_secrets", headers=h, params=params, json=body, timeout=30)
        r.raise_for_status()
        return r.json() if method == "GET" else None

    def refresh_token(self):
        if os.environ.get("ZOHO_REFRESH_TOKEN"):
            return os.environ["ZOHO_REFRESH_TOKEN"]
        rows = self._sb("GET", {"select": "value", "name": "eq.zoho_refresh_token"}) or []
        if rows:
            return rows[0]["value"]
        code = os.environ.get("ZOHO_GRANT_CODE")
        if not code:
            raise RuntimeError("No Zoho refresh token: add ZOHO_GRANT_CODE (Self Client code) or ZOHO_REFRESH_TOKEN")
        r = requests.post(f'{self.c["accounts_url"]}/oauth/v2/token', params={
            "code": code, "client_id": os.environ["ZOHO_CLIENT_ID"], "client_secret": os.environ["ZOHO_CLIENT_SECRET"],
            "grant_type": "authorization_code"}, timeout=30)
        j = r.json()
        if "refresh_token" not in j:
            raise RuntimeError(f"Zoho code swap failed (code expired? make a new one): {j.get('error', j)}")
        self._sb("POST", {"on_conflict": "name"}, [{"name": "zoho_refresh_token", "value": j["refresh_token"]}])
        print("Zoho connected: refresh token saved in the database (app_secrets).")
        return j["refresh_token"]

    def token(self):
        if self._tok and time.time() < self._exp - 60:
            return self._tok
        r = requests.post(f'{self.c["accounts_url"]}/oauth/v2/token', params={
            "refresh_token": self.refresh_token(),
            "client_id": os.environ["ZOHO_CLIENT_ID"],
            "client_secret": os.environ["ZOHO_CLIENT_SECRET"],
            "grant_type": "refresh_token"}, timeout=30)
        r.raise_for_status(); j = r.json()
        if "access_token" not in j:
            raise RuntimeError(f"Zoho auth failed: {j}")
        self._tok, self._exp = j["access_token"], time.time() + int(j.get("expires_in", 3600))
        return self._tok

    def _h(self):
        return {"Authorization": f"Zoho-oauthtoken {self.token()}"}

    # ---------------- CRM (read only)
    def coql(self, query):
        """Run a COQL query and page through all rows (2000 per page)."""
        rows, offset = [], 0
        base = query.strip().rstrip(";")
        if " limit " in base.lower():
            base = base[: base.lower().rindex(" limit ")]
        while True:
            q = f"{base} limit {offset}, 2000"
            for attempt in range(3):
                r = requests.post(f'{self.c["crm_api"]}/coql', headers=self._h(), json={"select_query": q}, timeout=60)
                if r.status_code == 204:
                    return rows
                if r.status_code == 429:
                    time.sleep(5 * (attempt + 1)); continue
                break
            if r.status_code >= 400:
                raise RuntimeError(f"COQL error {r.status_code}: {r.text[:300]} | {q[:200]}")
            j = r.json(); rows += j.get("data", [])
            if not j.get("info", {}).get("more_records"):
                return rows
            offset += 2000

    def coql_in(self, template, ids, size=50):
        """Run a query with an `IN ({ids})` placeholder in batches of 50 ids."""
        out = []
        ids = list(dict.fromkeys(ids))
        for i in range(0, len(ids), size):
            part = ",".join(f"'{x}'" for x in ids[i:i + size])
            out += self.coql(template.replace("{ids}", part))
        return out

    def record(self, module, rid):
        r = requests.get(f'{self.c["crm_api"]}/{module}/{rid}', headers=self._h(), timeout=60)
        if r.status_code == 204:
            return None
        r.raise_for_status(); return (r.json().get("data") or [None])[0]

    def users(self, kind="ActiveUsers"):
        """kind: ActiveUsers or AllUsers (also deactivated users – dashboard staff list, 23 Dec 2026)."""
        out, page = [], 1
        while True:
            r = requests.get(f'{self.c["crm_api"]}/users', headers=self._h(),
                             params={"type": kind, "page": page, "per_page": 200}, timeout=60)
            r.raise_for_status(); j = r.json()
            out += j.get("users", [])
            if not j.get("info", {}).get("more_records"):
                return out
            page += 1

    # ---------------- People (read only)
    def attendance(self, day):
        """Return {email_lower: status_dict} for one date (yyyy-mm-dd)."""
        from datetime import datetime
        d = datetime.strptime(day, "%Y-%m-%d").strftime("%d-%b-%Y")
        out, start = {}, 1
        while True:
            r = requests.get(f'{self.c["people_api"]}/people/api/attendance/getUserReport', headers=self._h(),
                             params={"sdate": d, "edate": d, "dateFormat": "dd-MMM-yyyy", "startIndex": start}, timeout=60)
            if r.status_code >= 400:
                raise RuntimeError(f"People error {r.status_code}: {r.text[:300]}")
            res = r.json().get("result") or r.json().get("response", {}).get("result", [])
            if isinstance(res, dict):
                res = res.get("result", [])
            for row in res or []:
                emp = row.get("employeeDetails", {})
                det = (row.get("attendanceDetails") or {}).get(day, {})
                out[(emp.get("mail id") or "").lower()] = det
            if not res or len(res) < 200:
                return out
            start += 200

    # ---------------- Sign (read only)
    def sign_requests(self, start_ms, end_ms):
        out, idx = [], 1
        while True:
            data = {"page_context": {"row_count": 100, "start_index": idx, "sort_column": "created_time", "sort_order": "ASC"}}
            r = requests.get(f'{self.c["sign_api"]}/requests', headers=self._h(), params={"data": json.dumps(data)}, timeout=60)
            if r.status_code >= 400:
                raise RuntimeError(f"Sign error {r.status_code}: {r.text[:200]}")
            j = r.json(); reqs = j.get("requests", [])
            out += [q for q in reqs if start_ms <= int(q.get("created_time", 0)) <= end_ms]
            if not j.get("page_context", {}).get("has_more_rows") or (reqs and int(reqs[-1]["created_time"]) > end_ms):
                return out
            idx += 100

    # ---------------- Mail (send only)
    def send(self, to, subject, html, cc=None):
        body = {"fromAddress": self.c["from_address"], "toAddress": to, "subject": subject,
                "content": html, "mailFormat": "html"}
        if cc:
            body["ccAddress"] = cc
        r = requests.post(f'{self.c["mail_api"]}/accounts/{self.c["mail_account_id"]}/messages',
                          headers=self._h(), json=body, timeout=60)
        if r.status_code >= 400:
            raise RuntimeError(f"Mail error {r.status_code}: {r.text[:300]}")
        return r.json().get("data", {}).get("messageId")
