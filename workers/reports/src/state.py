"""Small JSON state files kept in the repo (state/). The workflow commits them after each run."""
import json, os

ROOT = os.path.join(os.path.dirname(__file__), "..", "state")

def _p(name):
    return os.path.join(ROOT, name)

def load(name, default):
    try:
        with open(_p(name)) as f:
            return json.load(f)
    except FileNotFoundError:
        return default

def save(name, data):
    os.makedirs(ROOT, exist_ok=True)
    with open(_p(name), "w") as f:
        json.dump(data, f, indent=1, ensure_ascii=False, default=str)

def already_sent(key):
    return key in load("sent_log.json", {})

def mark_sent(key, info):
    s = load("sent_log.json", {})
    s[key] = info
    # keep only the last 2000 entries
    if len(s) > 2000:
        s = dict(list(s.items())[-2000:])
    save("sent_log.json", s)
