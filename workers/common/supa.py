"""Tiny Supabase REST client (service-role key, server side only — never ship this key to the browser)."""
import os, json, requests

class Supa:
    def __init__(self):
        self.url = os.environ["SUPABASE_URL"].rstrip("/") + "/rest/v1"
        k = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
        self.h = {"apikey": k, "Authorization": f"Bearer {k}", "Content-Type": "application/json"}

    def select(self, table, params=None):
        r = requests.get(f"{self.url}/{table}", headers=self.h, params=params or {"select": "*"}, timeout=60)
        r.raise_for_status(); return r.json()

    def upsert(self, table, rows, on_conflict="id", chunk=500):
        n = 0
        for i in range(0, len(rows), chunk):
            part = rows[i:i + chunk]
            r = requests.post(f"{self.url}/{table}", params={"on_conflict": on_conflict},
                              headers={**self.h, "Prefer": "resolution=merge-duplicates,return=minimal"},
                              data=json.dumps(part, default=str), timeout=120)
            if r.status_code >= 400:
                raise RuntimeError(f"Supabase {table} {r.status_code}: {r.text[:300]}")
            n += len(part)
        return n

    def insert(self, table, row, returning=False):
        r = requests.post(f"{self.url}/{table}", headers={**self.h, "Prefer": "return=representation" if returning else "return=minimal"},
                          data=json.dumps(row, default=str), timeout=60)
        if r.status_code >= 400:
            raise RuntimeError(f"Supabase {table} {r.status_code}: {r.text[:300]}")
        return r.json()[0] if returning else None

    def update(self, table, match, values):
        r = requests.patch(f"{self.url}/{table}", headers={**self.h, "Prefer": "return=minimal"},
                           params={k: f"eq.{v}" for k, v in match.items()}, data=json.dumps(values, default=str), timeout=60)
        r.raise_for_status()

    def rpc(self, fn, args):
        r = requests.post(f"{self.url}/rpc/{fn}", headers=self.h, data=json.dumps(args, default=str), timeout=300)
        if r.status_code >= 400:
            raise RuntimeError(f"Supabase rpc {fn} {r.status_code}: {r.text[:300]}")
        return r.json()
