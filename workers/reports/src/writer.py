"""Personal writing with Claude through Kiro CLI (headless mode, KIRO_API_KEY).
The AI ONLY writes words. It never decides numbers or warnings. If Kiro fails, fixed text is used."""
import json, os, re, shutil, subprocess

PROMPT = """You write short, warm, professional notes for the daily CRM email of each counselor at
Surrey Immigration Consultancy (offices in Ludhiana, Karnal and Surrey BC). Sign-off is done elsewhere.

For EACH person in the JSON below, write:
- "intro": 2-3 sentences. Personal and human. Use the facts: occasion/holiday greeting if any, welcome back
  after absence, praise for good numbers or a clean streak, calm and supportive if they have a warning.
  Never invent numbers. Never contradict the status. Never threaten.
- "done": up to 3 short bullet strings praising concrete things they did (use only the given numbers).
- "tips": up to 3 short, specific, practical solutions for today (which leads to call first, what to clear,
  e.g. "Call the 3 Ai Sensy leads from yesterday before 12 PM"). Always include contacting new leads within 24 hours if they have pending leads.
Plain English, simple words (staff are Indian/Canadian; no idioms), no emojis except at most one per intro.

Return ONLY JSON: {"<user_id>": {"intro": "...", "done": ["..."], "tips": ["..."]}, ...}

PEOPLE:
"""

def _fallback(f):
    first = f["first_name"]
    occ = f.get("occasion")
    intro = (f"{occ}, {first}! " if occ else f"Hi {first}, ") + "here is your Zoho activity for " + f["date_label"] + "."
    if f["status"] == "ok":
        intro += " Great work – nothing is pending from you."
    elif f["status"].startswith("w"):
        intro += " Some leads were not contacted in time. Please clear them first today – you can do it."
    done = []
    if f["calls_made"]:
        done.append(f'You completed {f["calls_made"]} calls.')
    if f["notes"]:
        done.append(f'You added {f["notes"]} notes.')
    if f["retained"]:
        done.append(f'You retained {f["retained"]} client(s) – excellent!')
    tips = ["Please contact every lead created or assigned to you within 24 hours."]
    if f["pending_leads"]:
        tips.insert(0, f'Start with your {f["pending_leads"]} pending lead(s) – oldest first.')
    return {"intro": intro, "done": done[:3], "tips": tips[:3]}

def write(cfg, facts_list):
    """facts_list: list of dicts with user_id, first_name, status, numbers, occasion... -> {user_id: text}"""
    out = {f["user_id"]: _fallback(f) for f in facts_list}
    w = cfg.get("writer", {})
    if not w.get("enabled") or not os.environ.get("KIRO_API_KEY") or not shutil.which("kiro-cli"):
        print("Writer: using fixed text (Kiro not available)")
        return out
    try:
        subprocess.run(["kiro-cli", "settings", "chat.defaultModel", w.get("kiro_model", "claude-sonnet-4.6")],
                       capture_output=True, timeout=60)
        prompt = PROMPT + json.dumps(facts_list, ensure_ascii=False, default=str)
        r = subprocess.run(["kiro-cli", "chat", "--no-interactive", prompt], capture_output=True, text=True,
                           timeout=w.get("timeout_seconds", 180))
        m = re.search(r"\{.*\}", r.stdout, re.S)
        ai = json.loads(m.group(0)) if m else {}
        for uid, t in ai.items():
            if uid in out and isinstance(t, dict) and t.get("intro"):
                out[uid] = {"intro": str(t["intro"])[:600], "done": [str(x)[:200] for x in t.get("done", [])][:3],
                            "tips": [str(x)[:200] for x in t.get("tips", [])][:3]}
        print(f"Writer: Kiro wrote text for {len(ai)} people")
    except Exception as e:
        print("Writer: Kiro failed, using fixed text:", e)
    return out
