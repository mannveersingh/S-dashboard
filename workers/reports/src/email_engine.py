"""Surrey Immigration – daily CRM email engine.
Usage:
  python3 email_engine.py staff  data.json  out_dir/   -> one HTML per staff member (out_dir/<user_id>.html)
  python3 email_engine.py boss   data.json  out.html
data.json schemas are documented in the runbook (STAFF_SCHEMA / BOSS_SCHEMA).
Design: Surrey red theme, white header with logo, red gradient banner/footer,
responsive (desktop 5 cards per row, tablet 3, phone 2)."""
import json, sys, os, html

LOGO = "https://raw.githubusercontent.com/mannveersingh/surrey-email-assets/main/surrey-logo-300.png"
CRM_BASE = "https://crm.zoho.in/crm/org60059564997/tab/"
RED, DARK, GREY, LINE, SOFT = "#C8102E", "#2B2B2B", "#5F6670", "#EBD3D5", "#FBF6F6"
DEEP, PINK = "#8A0F17", "#FDF1F1"
GREEN, AMBER = "#15803D", "#B45309"
GRAD = f"background-color:{DEEP};background-image:linear-gradient(120deg,#7A0C14 0%,{DEEP} 35%,#B3121F 70%,{RED} 100%);"
FONT = "font-family:Inter,'Segoe UI',Roboto,Arial,Helvetica,sans-serif;"
E = lambda t: html.escape(str(t)) if t is not None else ""

CSS = """<style>
.kpi{box-sizing:border-box}
.mshow{display:none}
@media only screen and (max-width:640px){
 .wrap{padding:0!important}
 .card{border-radius:0!important;border-left:0!important;border-right:0!important}
 .px{padding-left:16px!important;padding-right:16px!important}
 .logo{width:76px!important}
 .hdr-l{width:84px!important}
 .hdr-r{font-size:11px!important}
 .kpi{width:31.3%!important;margin:0 1% 9px!important;padding:12px 4px 10px!important}
 .kpi .n{font-size:21px!important}
 .half{width:100%!important;margin:0 0 10px!important}
 .third{width:100%!important;margin:0 0 10px!important}
 .hm{display:none!important}
 .mshow{display:block!important}
 .tbl td{padding:8px 5px!important;font-size:12px!important}
 .tbl span{font-size:9.5px!important;padding:2px 6px!important;white-space:normal!important;line-height:1.3!important;border-radius:8px!important}
 .btn a{display:block!important;padding:13px 16px!important}
 .h1{font-size:19px!important}
 .lad{display:block!important;width:auto!important;margin:0 0 6px!important;text-align:left!important;padding:9px 12px!important}
 .lad .st{display:inline!important;margin-right:8px!important}
 .lad .lb{display:inline!important}
 .tl td{font-size:9px!important}
}
</style>"""

def shell(title, subtitle, body, width=640):
    return f"""<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{E(title)}</title>{CSS}</head>
<body style="margin:0;padding:0;background:#F4EEEE;{FONT}color:{DARK};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="wrap" style="background:#F4EEEE;padding:28px 12px;"><tr><td align="center">
<table role="presentation" width="{width}" cellpadding="0" cellspacing="0" class="card" style="max-width:{width}px;width:100%;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #E7D2D3;">
<tr><td class="px" style="padding:16px 28px;background:#fff;">
 <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
  <td width="110" class="hdr-l" valign="middle"><img class="logo" src="{LOGO}" alt="Surrey Immigration Consultancy" width="100" style="display:block;width:100px;height:auto;border:0;"></td>
  <td align="right" valign="middle" class="hdr-r" style="{FONT}font-size:12px;color:{GREY};line-height:1.6;"><b style="color:{DEEP};font-size:13px;">Surrey Immigration Consultancy</b><br>CRM Performance Desk</td>
 </tr></table></td></tr>
<tr><td class="px" style="{GRAD}padding:22px 28px;{FONT}color:#fff;">
  <div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#FFD6D8;font-weight:700;">{E(title)}</div>
  <div class="h1" style="font-size:22px;font-weight:800;margin-top:6px;line-height:1.3;color:#fff;">{subtitle}</div>
</td></tr>
{body}
<tr><td class="px" style="{GRAD}padding:20px 28px;{FONT}color:#FFE3E4;font-size:11px;line-height:1.8;" align="center">
 <b style="color:#fff;font-size:12px;">Surrey Immigration Consultancy</b><br>Surrey, BC &nbsp;·&nbsp; Ludhiana &nbsp;·&nbsp; Karnal
</td></tr></table></td></tr></table></body></html>"""

def kpis(items, rows2=None):
    if rows2:
        a=kpis(items); b=kpis(rows2)
        a=a[a.index('">')+2:a.rindex('</td></tr>')]; b=b[b.index('">')+2:b.rindex('</td></tr>')]
        return f'<tr><td class="px" style="background:#fff;padding:20px 22px 10px;text-align:center;font-size:0;border-bottom:1px solid {LINE};">{a}<div style="height:2px;"></div>{b}</td></tr>'
    cells = "".join(f"""<div class="kpi" style="display:inline-block;box-sizing:border-box;vertical-align:top;width:18.4%;margin:0 0.8% 10px;background:#fff;border:1px solid {LINE};border-top:4px solid {c};border-radius:10px;padding:14px 6px 12px;text-align:center;{FONT}"><div class="n" style="font-size:24px;font-weight:800;color:{c};line-height:1.1;">{E(n)}</div><div style="font-size:11px;color:{GREY};margin-top:6px;line-height:1.3;">{E(l)}</div></div>""" for n,l,c in items)
    return f'<tr><td class="px" style="background:#fff;padding:20px 22px 10px;text-align:center;font-size:0;border-bottom:1px solid {LINE};">{cells}</td></tr>'

def h(text, color=DEEP):
    return f'<div style="font-size:15px;font-weight:800;color:{color};margin:0 0 12px;padding:2px 0 2px 10px;border-left:4px solid {RED};">{text}</div>'

def section(inner, pad="22px 28px 6px"):
    return f'<tr><td class="px" style="padding:{pad};{FONT}font-size:14px;line-height:1.6;">{inner}</td></tr>'

def badge(text, kind):
    bg, fg = {"ok":("#E7F7EE",GREEN),"rem":("#FFF4E5",AMBER),"w":("#FDE2E3",RED),"final":(RED,"#fff"),
              "review":(DEEP,"#fff"),"info":("#EEF0F2",GREY)}[kind]
    return f'<span style="display:inline-block;background:{bg};color:{fg};font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;letter-spacing:.5px;white-space:nowrap;">{E(text)}</span>'

def alert(inner, tone="red"):
    bd, bg = (RED, "#FDF2F2") if tone=="red" else (GREEN, "#EEFAF2")
    return f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid {LINE};border-left:5px solid {bd};border-radius:8px;background:{bg};"><tr><td style="padding:14px 16px;{FONT}font-size:13px;line-height:1.7;">{inner}</td></tr></table>'

def numbered(items):
    return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;line-height:1.6;">' + "".join(
        f'<tr><td width="26" valign="top" style="color:{RED};font-weight:800;">{i}</td><td style="padding-bottom:9px;">{t}</td></tr>' for i,t in enumerate(items,1)) + '</table>'

def ladder(level=None):
    steps=[("Warning 1","#FFF6E8","#F6D9A8","#9A5B00"),("Warning 2","#FFEBDD","#F5C3A0","#9A3412"),("Warning 3","#FDE4E6","#F2B8BD",RED),("Final Warning",RED,RED,"#fff"),("Management Review",DEEP,DEEP,"#fff")]
    cells=""
    for i,(t,bg,bd,fg) in enumerate(steps,1):
        cur = (level==i)
        ring = f"box-shadow:0 0 0 3px {DARK};" if cur else ""
        here = f'<div class="lb" style="font-size:10px;font-weight:800;color:{fg};margin-top:4px;">◀ YOU ARE HERE</div>' if cur else ""
        cells+=f'<td class="lad" width="20%" valign="middle" style="width:20%;background:{bg};border:1px solid {bd};border-radius:10px;padding:12px 4px;text-align:center;{ring}{FONT}"><div class="st" style="font-size:10px;font-weight:700;color:{fg};opacity:.85;letter-spacing:1px;">STEP {i}</div><div class="lb" style="font-size:12px;font-weight:800;color:{fg};margin-top:4px;line-height:1.25;">{t}</div>{here}</td>'
    return f'<table role="presentation" width="100%" cellpadding="0" cellspacing="6" style="margin-top:10px;border-collapse:separate;table-layout:fixed;"><tr>{cells}</tr></table>'

def link_table(head, rows, more=0):
    """rows: [(name, detail, url)]"""
    r = ""
    for i,(n,d,u) in enumerate(rows):
        bg = SOFT if i%2 else "#fff"
        r += f'<tr style="background:{bg};"><td style="padding:9px 10px;border-bottom:1px solid {LINE};font-weight:600;">{E(n)}<div class="mshow" style="display:none;font-size:11px;font-weight:400;color:{GREY};margin-top:2px;">{E(d)}</div></td><td class="hm" style="padding:9px 10px;border-bottom:1px solid {LINE};color:{GREY};">{E(d)}</td><td align="right" style="padding:9px 10px;border-bottom:1px solid {LINE};white-space:nowrap;"><a href="{E(u)}" style="color:{RED};font-weight:700;text-decoration:none;">Open →</a></td></tr>'
    if more: r += f'<tr><td colspan="3" style="padding:10px;color:{GREY};font-size:12px;">+ {more} more in Zoho CRM</td></tr>'
    return f'''<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="tbl" style="font-size:13px;border:1px solid {LINE};border-radius:8px;border-collapse:separate;overflow:hidden;">
<tr style="{GRAD}color:#fff;"><td style="padding:9px 10px;font-weight:700;">{E(head[0])}</td><td class="hm" style="padding:9px 10px;font-weight:700;">{E(head[1])}</td><td style="padding:9px 10px;"></td></tr>{r}</table>'''

LEVEL_TXT = {0:"REMINDER", 1:"WARNING 1", 2:"WARNING 2", 3:"WARNING 3", 4:"FINAL WARNING", 5:"MANAGEMENT REVIEW"}


APP_COL = {"CRM":"#C8102E","Cliq":"#2563EB","Sign":"#D97706","WorkDrive":"#15803D","Mail":"#7C3AED"}
def _hm(m): hh,mm=divmod(int(m),60); return f'{(hh-1)%12+1}:{mm:02d} {"AM" if hh<12 else "PM"}'
def _dur(m): m=int(m); return f'{m//60}h {m%60:02d}m' if m>=60 else f'{m}m'
def multi_app_time(t):
    """t: {tz, apps:[{name, minutes:[int minute-of-day], detail, status:'ok'|'partial'|'na', note}]}"""
    apps=[a for a in t["apps"]]
    live=[a for a in apps if a.get("minutes")]
    allm=sorted(m for a in live for m in a["minutes"])
    if not allm:
        return alert('<b style="color:'+RED+';">No activity was recorded in any Zoho app on this day.</b>')
    hours={}
    for a in live:
        for m in a["minutes"]: hours.setdefault(m//60,{}).setdefault(a["name"],0); hours[m//60][a["name"]]+=1
    lo=min(9,min(hours)); hi=max(19,max(hours))
    cells=""
    for hr in range(lo,hi+1):
        c=hours.get(hr)
        if c:
            tot=sum(c.values()); used=[a for a in live if c.get(a["name"])]
            raw={a["name"]:max(c[a["name"]]/tot,0.3) for a in used}; rs=sum(raw.values()); segs=""
            for a in used:
                segs+=f'<td width="{round(100*raw[a["name"]]/rs)}%" style="background:{APP_COL[a["name"]]};height:18px;font-size:0;line-height:0;">&nbsp;</td>'
            bar=f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;border-radius:3px;overflow:hidden;border-collapse:collapse;"><tr>{segs}</tr></table>'
        else:
            bar='<div style="height:18px;border-radius:3px;background:#EFE3E4;"></div>'
        cells+=f'<td align="center" valign="top" style="padding:0 1px;">{bar}<div style="font-size:10px;color:{GREY};margin-top:3px;">{(hr-1)%12+1}{"a" if hr<12 else "p"}</div></td>'
    legend=" &nbsp; ".join(f'<span style="white-space:nowrap;"><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:{APP_COL[a["name"]]};vertical-align:middle;"></span> {E(a["name"])}</span>' for a in apps if a.get("status")!="na")
    # per-app table
    hd=f'<tr style="{GRAD}color:#fff;"><td style="padding:9px 10px;font-weight:700;">App</td><td align="center" style="padding:9px 6px;font-weight:700;">First</td><td align="center" style="padding:9px 6px;font-weight:700;">Last</td><td align="right" style="padding:9px 10px;font-weight:700;">Actions</td></tr>'
    rws=""
    for i,a in enumerate(apps):
        bg=SOFT if i%2 else "#fff"; dot=f'<i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:{APP_COL[a["name"]]};vertical-align:middle;margin-right:6px;"></i>'
        sub="".join(f'<div style="font-size:11px;font-weight:400;color:{GREY};margin-top:2px;line-height:1.35;">{x}</div>' for x in (a.get("detail"),a.get("note")) if x)
        if a.get("status")=="na":
            rws+=f'<tr style="background:{bg};"><td style="padding:9px 10px;border-bottom:1px solid {LINE};font-weight:600;color:{GREY};">{dot}{E(a["name"])}{sub}</td><td colspan="3" align="right" style="padding:9px 10px;border-bottom:1px solid {LINE};color:{GREY};font-size:12px;">Not tracked yet</td></tr>'
            continue
        ms=sorted(a.get("minutes") or [])
        f_,l_=(_hm(ms[0]),_hm(ms[-1])) if ms else ("–","–")
        det=""
        rws+=f'<tr style="background:{bg};"><td style="padding:9px 10px;border-bottom:1px solid {LINE};font-weight:600;">{dot}{E(a["name"])}{sub}</td><td align="center" style="padding:9px 6px;border-bottom:1px solid {LINE};white-space:nowrap;">{f_}</td><td align="center" style="padding:9px 6px;border-bottom:1px solid {LINE};white-space:nowrap;">{l_}</td><td align="right" style="padding:9px 10px;border-bottom:1px solid {LINE};font-weight:700;">{len(ms)}{det}</td></tr>'
    gaps=[b-a for a,b in zip(allm,allm[1:])]
    tot=[("First action (any app)",_hm(allm[0])),("Last action (any app)",_hm(allm[-1])),("Time between first and last",_dur(allm[-1]-allm[0])),
         ("Hours with activity",f'{len(hours)} hours'),("Longest break with no activity",_dur(max(gaps) if gaps else 0)),("Total actions",str(len(allm)))]
    tr="".join(f'<tr style="background:{SOFT if i%2 else "#fff"};"><td style="padding:10px 12px;border-bottom:1px solid {LINE};color:{GREY};">{a_}</td><td align="right" style="padding:10px 12px;border-bottom:1px solid {LINE};font-weight:700;">{b_}</td></tr>' for i,(a_,b_) in enumerate(tot))
    return f'''<div style="font-size:12px;color:{GREY};margin:0 0 6px;">Your activity by hour ({E(t["tz"])}). Each colour shows which app you used in that hour.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="tl" style="table-layout:fixed;margin-bottom:6px;"><tr>{cells}</tr></table>
<div style="font-size:11px;color:{DARK};margin:0 0 14px;">{legend}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="tbl" style="font-size:13px;border:1px solid {LINE};border-radius:8px;border-collapse:separate;overflow:hidden;margin-bottom:12px;">{hd}{rws}</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;border:1px solid {LINE};border-radius:8px;border-collapse:separate;overflow:hidden;">{tr}</table>
<p style="margin:8px 0 0;font-size:11px;color:{GREY};line-height:1.5;">Zoho apps do not share login or screen time, so this is measured from the work you saved: CRM updates, notes, calls and deals, and Zoho Sign agreements sent. Time spent only reading is not counted. Document names are never included.</p>'''

# ---------------------------------------------------------------- PERSONAL TOUCH (added 30 Nov 2026)
import datetime as _dt
SIGN_NAME = "Mannveer Singh"
SIGN_TITLE = "CRM Administration"   # designation shown under the name
# (month, day, India?, Canada?, emoji, name, wish)  dates checked 30 Nov 2026; lunar dates are provisional
FEST = {
 "2026-12-25":("🎄","Christmas","Merry Christmas! Wishing you and your family peace and joy."),
 "2027-01-01":("🎉","New Year","Happy New Year! Let's make 2027 our best year yet."),
 "2027-01-13":("🔥","Lohri","Happy Lohri! May the bonfire bring warmth and success to your home."),
 "2027-01-14":("🪁","Makar Sankranti","Happy Makar Sankranti!"),
 "2027-01-15":("🙏","Guru Gobind Singh Ji Gurpurab","Warm wishes on Guru Gobind Singh Ji's Gurpurab."),
 "2027-01-26":("🇮🇳","Republic Day","Happy Republic Day!"),
 "2027-02-15":("🍁","Family Day (BC)","Happy Family Day! Enjoy the time with your loved ones."),
 "2027-03-22":("🎨","Holi","Happy Holi! Wishing you a colourful and joyful day."),
 "2027-03-26":("✝️","Good Friday","Wishing you a peaceful Good Friday."),
 "2027-04-14":("🌾","Vaisakhi","Happy Vaisakhi! May this harvest season bring growth for all of us."),
 "2027-05-24":("🍁","Victoria Day","Happy Victoria Day!"),
 "2027-07-01":("🇨🇦","Canada Day","Happy Canada Day!"),
 "2027-08-02":("🍁","BC Day","Happy BC Day!"),
 "2027-08-15":("🇮🇳","Independence Day","Happy Independence Day!"),
 "2027-08-17":("🪢","Raksha Bandhan","Happy Raksha Bandhan!"),
 "2027-09-06":("🍁","Labour Day","Happy Labour Day!"),
 "2027-10-09":("🏹","Dussehra","Happy Dussehra! May good always win."),
 "2027-10-11":("🦃","Thanksgiving","Happy Thanksgiving! Thank you for your hard work."),
 "2027-10-29":("🪔","Diwali & Bandi Chhor Divas","Happy Diwali and Bandi Chhor Divas! Wishing you light, happiness and prosperity."),
 "2027-11-14":("🙏","Guru Nanak Dev Ji Gurpurab","Warm wishes on Guru Nanak Dev Ji's Gurpurab."),
 "2027-12-25":("🎄","Christmas","Merry Christmas! Wishing you and your family peace and joy."),
}
def occasion(send_date, birthday=None, joined=None):
    """Return (emoji,title,text) for today or tomorrow, else None. Dates ISO yyyy-mm-dd."""
    if not send_date: return None
    d=_dt.date.fromisoformat(send_date)
    if birthday and birthday[5:]==send_date[5:]: return ("🎂","Happy Birthday","Wishing you a wonderful birthday and a great year ahead from all of us at Surrey Immigration.")
    if joined and joined[5:]==send_date[5:] and joined[:4]<send_date[:4]:
        n=int(send_date[:4])-int(joined[:4]); return ("🏅",f"{n} year{'s' if n>1 else ''} with Surrey",f"Happy work anniversary! Thank you for {n} year{'s' if n>1 else ''} of hard work with us.")
    if send_date in FEST: return FEST[send_date]
    t=(d+_dt.timedelta(days=1)).isoformat()
    if t in FEST: e,n,w=FEST[t]; return (e,f"{n} tomorrow",w)
    return None

MOOD_LINE = {
 "great":  "Excellent work yesterday. You were one of the strongest on the team. Keep this standard every day.",
 "steady": "Good, steady work yesterday. Here is your summary and where to focus today.",
 "support":"Yesterday was not your best day, but you are on the right track. Clear the items below first and today will be better.",
 "strict": "Your work yesterday was not acceptable. The items below were not done. They must be completed today, without excuses.",
}
def pick_mood(d):
    """great | steady | support | strict. Override with d['mood']."""
    if d.get("mood"): return d["mood"]
    k=d["kpis"]; lvl=d.get("warning_level",0); st=d.get("status","rem")
    if d.get("grace"): return "support"
    active = (k.get("calls_made",0)+k.get("notes",0)+k.get("calls_scheduled",0))
    if st=="warn" or lvl>=1 or active==0: return "strict"
    if st=="ok" and d.get("above_team_avg"): return "great"
    if st=="ok": return "steady"
    return "support"

def occasion_box(o, strict=False):
    e,t,w=o
    return (f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FFF8E6;border:1px solid #F3D9A4;border-radius:10px;margin:0 0 16px;">'
            f'<tr><td style="padding:12px 16px;font-size:14px;line-height:1.6;"><span style="font-size:22px;vertical-align:middle;">{e}</span> '
            f'<b style="color:#8A0F17;">{t}</b><br><span style="color:#374151;">{w}</span></td></tr></table>')

# ---------------------------------------------------------------- STAFF
def staff_email(d):
    k = d["kpis"]; lvl = d.get("warning_level",0); status = d.get("status","rem")  # ok | rem | warn
    cards = [(k["leads_assigned"],"Leads assigned",DEEP),(k["calls_made"],"Calls made",GREEN if k["calls_made"] else RED),
             (k["calls_scheduled"],"Calls scheduled",GREEN if k["calls_scheduled"] else RED),(k["notes"],"Notes added",GREEN if k["notes"] else RED),
             (k["overdue"],"Overdue tasks",RED if k["overdue"] else GREEN)]
    body = kpis(cards)
    if "leads_created" in k:
        pos=lambda v:(GREEN if v else GREY)
        body = kpis(cards, [(k["leads_created"],"Leads created",DEEP),(k["tasks_created"],"Tasks created",DEEP),
                      (k["converted"],"Converted",pos(k["converted"])),(k["retained"],"Retained",pos(k["retained"])),
                      (k["crm_actions"],"CRM actions",DEEP)])
    intro = d.get("intro") or ""
    if status=="ok":
        box = alert(f'{badge("ALL CLEAR","ok")} &nbsp;<b>Great work. No pending items.</b><br>Warning level: <b>{lvl} of 4</b>', "green")
    else:
        lab = "REMINDER" if lvl==0 else LEVEL_TXT[lvl]
        kind = "rem" if lvl==0 else ("final" if lvl==4 else "w")
        box = alert(f'{badge(lab,kind)} &nbsp;<b>Warning level: {lvl} of 4</b><br>{d.get("status_text","")}')
    mood = pick_mood(d); strict = mood=="strict"
    if not intro: intro = MOOD_LINE[mood]
    occ = occasion(d.get("send_date"), d.get("birthday"), d.get("joined"))
    greet = f'<b>{E(d["first_name"])}</b>,' if strict else f'Hi <b>{E(d["first_name"])}</b>,'
    wb = d.get("welcome_back")
    if wb:
        greet = f'Welcome back, <b>{E(d["first_name"])}</b>!'
        intro = f'You were away {E(wb.get("away",""))}. Here is what came in while you were away and where to start.'
    body += section((occasion_box(occ) if occ else "") + f'<p style="margin:0 0 14px;">{greet}</p><p style="margin:0 0 16px;">{intro}</p>{box}')
    if wb and wb.get("came_in"):
        body += section(h("📥 While you were away") + numbered(wb["came_in"]))
    if d.get("week"):
        w=d["week"]
        rows="".join(f'<tr style="background:{SOFT if i%2 else "#fff"};"><td style="padding:8px 10px;border-bottom:1px solid {LINE};font-weight:600;">{E(r["day"])}</td><td align="center" style="padding:8px;border-bottom:1px solid {LINE};">{r["leads"]}</td><td align="center" style="padding:8px;border-bottom:1px solid {LINE};">{r["calls"]}</td><td align="center" style="padding:8px;border-bottom:1px solid {LINE};">{r["notes"]}</td><td align="center" style="padding:8px;border-bottom:1px solid {LINE};">{r["retained"]}</td></tr>' for i,r in enumerate(w["days"]))
        tot=w["totals"]
        rows+=f'<tr style="background:{PINK};font-weight:800;"><td style="padding:9px 10px;">Week total</td><td align="center">{tot["leads"]}</td><td align="center">{tot["calls"]}</td><td align="center">{tot["notes"]}</td><td align="center">{tot["retained"]}</td></tr>'
        tbl=f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="tbl" style="font-size:13px;border:1px solid {LINE};border-radius:8px;border-collapse:separate;overflow:hidden;"><tr style="{GRAD}color:#fff;"><td style="padding:9px 10px;font-weight:700;">Day</td><td align="center" style="font-weight:700;">Leads</td><td align="center" style="font-weight:700;">Calls</td><td align="center" style="font-weight:700;">Notes</td><td align="center" style="font-weight:700;">Retained</td></tr>{rows}</table>'
        body += section(h(f"📅 Your week · {E(w.get('label',''))}") + tbl + (f'<p style="margin:10px 0 0;font-size:13px;">{w["verdict"]}</p>' if w.get("verdict") else ""))
    pr = d.get("progress") or {}
    chips=[]
    if pr.get("clean_streak",0)>=2 and not strict: chips.append(f'🔥 <b>{pr["clean_streak"]} clean days in a row</b>')
    if pr.get("best_week") and not strict: chips.append('🏆 <b>Your best week this month</b>')
    if pr.get("my_mtd") is not None and pr.get("target"):
        share=round(100*pr["my_mtd"]/pr["target"]) if pr["target"] else 0
        chips.append(f'🎯 You have retained <b>{pr["my_mtd"]}</b> this month = <b>{share}%</b> of the {E(pr.get("branch",""))} target ({pr["target"]})')
    if pr.get("note"): chips.append(pr["note"])
    if chips:
        body += section(h("📈 Your progress", GREEN if not strict else DEEP) + "<br>".join(chips))
    CF = d.get("call_first") or []
    if CF:
        rows=[(c["name"], c.get("why",""), CRM_BASE+c.get("module","Leads")+"/"+c["id"]) for c in CF[:3]]
        bt = f'<p style="margin:10px 0 0;font-size:13px;">⏰ <b>Best time to call:</b> {E(d["best_time"])}</p>' if d.get("best_time") else ""
        body += section(h("🎯 Call these 3 first today") + link_table(("Lead","Why first"), rows) + bt)
    t = d["time"]
    if t.get("apps"):
        body += section(h("⏱ Your time across Zoho apps") + multi_app_time(t))
    elif not t.get("actions"):
        tsec = alert('<b style="color:'+RED+';">No CRM activity was recorded on this day.</b><br>No lead was updated, and no note, call, task or deal was saved under your name.')
        body += section(h("⏱ Your time on CRM") + tsec)
    else:
        hrs=set(t["active_hours"]); lo=min(9,min(hrs)); hi=max(19,max(hrs))
        strip="".join(f'<td align="center" style="padding:0 1px;"><div style="height:16px;border-radius:3px;background:{RED if h in hrs else "#EFE3E4"};"></div><div style="font-size:10px;color:{GREY};margin-top:3px;">{(h-1)%12+1}{"a" if h<12 else "p"}</div></td>' for h in range(lo,hi+1))
        rows=[("First CRM action",t["first"]),("Last CRM action",t["last"]),("Time between first and last",t["span"]),
              ("Hours with CRM activity",f'{len(hrs)} hours'),("Longest break with no activity",t["longest_gap"]),
              ("Total CRM actions",f'{t["actions"]} <span style="font-weight:400;color:{GREY};font-size:12px;">({t["breakdown"]})</span>')]
        tr="".join(f'<tr style="background:{SOFT if i%2 else "#fff"};"><td style="padding:10px 12px;border-bottom:1px solid {LINE};color:{GREY};">{a_}</td><td align="right" style="padding:10px 12px;border-bottom:1px solid {LINE};font-weight:700;">{b_}</td></tr>' for i,(a_,b_) in enumerate(rows))
        tsec = f'''<div style="font-size:12px;color:{GREY};margin:0 0 6px;">Your CRM activity by hour ({t["tz"]}). Red = you saved something in CRM that hour.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="tl" style="table-layout:fixed;margin-bottom:12px;"><tr>{strip}</tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;border:1px solid {LINE};border-radius:8px;border-collapse:separate;overflow:hidden;">{tr}</table>'''
        body += section(h("⏱ Your time on CRM") + tsec + f'<p style="margin:8px 0 0;font-size:11px;color:{GREY};line-height:1.5;">Zoho CRM does not share login times, so this is measured from the work you saved in CRM: lead updates, notes, calls, tasks and deals. Time spent only reading records is not counted.</p>')
    if d.get("done"):
        body += section(h("👍 What you did well", GREEN) + numbered(d["done"]))
    if d.get("tips"):
        body += section(h("💡 Your plan for today") + numbered(d["tips"]))
    if d.get("incorrect"):
        body += section(h("⚠️ Things that are not correct", RED) + numbered(d["incorrect"]))
    if status != "ok":
        body += section(h("✅ What to do today") + numbered([
            "<b>Call every pending lead below</b> and log the call in CRM.",
            "If the client doesn't answer, <b>schedule a follow-up call</b> in CRM.",
            "<b>Add a note</b> with the outcome or the reason there was no contact.",
            "Close or reschedule every <b>overdue task</b>."]))
    P = d.get("pending",[])
    if P:
        rows = [(p["name"], f'{p.get("source","")} · {p.get("arrived","")}', CRM_BASE+"Leads/"+p["id"]) for p in P[:40]]
        body += section(h(f"📋 Pending leads ({len(P)}): no call, note or scheduled call", RED) + link_table(("Lead","Source · Arrived"), rows, max(0,len(P)-40)))
    O = d.get("overdue_items",[])
    if O:
        rows = [(o["subject"], f'Due {o["due"]} · {o["days"]} day(s) late', CRM_BASE+o.get("module","Tasks")+"/"+o["id"]) for o in O]
        body += section(h(f"⏰ Overdue items ({len(O)})", RED) + link_table(("Item","Due"), rows))
    body += section(h("ℹ️ How warnings work") + f'<p style="margin:0;font-size:13px;color:#374151;">A warning is issued only for a <b>serious miss</b>: a lead with no call, note or scheduled call after <b>24 hours</b>, or a task or call more than <b>2 days overdue</b>. Repeating serious misses after being told moves you up the scale:</p>' + ladder(lvl if lvl else None))
    body += section(f'<table role="presentation" cellpadding="0" cellspacing="0" align="center"><tr><td class="btn" style="{GRAD}border-radius:8px;"><a href="{CRM_BASE}Leads" style="display:inline-block;padding:13px 28px;color:#fff;font-weight:700;font-size:14px;text-decoration:none;{FONT}">Open my leads in Zoho CRM</a></td></tr></table>', "18px 28px")
    body += section(f'<p style="margin:0;font-size:13px;color:#374151;">If anything here is wrong (for example, you called from your phone but didn\'t log it), reply to this email today and it will be corrected.</p><p style="margin:16px 0 6px;font-size:13px;font-style:italic;color:#374151;">{d.get("signoff") or ""}</p><p style="margin:10px 0 22px;font-size:13px;">Regards,<br><b>{SIGN_NAME}</b><br><span style="color:{GREY};">{SIGN_TITLE} · Surrey Immigration Consultancy</span></p>', "6px 28px 4px")
    return shell("Daily CRM Activity Report", f'{E(d["full_name"])} · {E(d["date_label"])}', body)

# ---------------------------------------------------------------- BOSS
def st(code):
    return {"top":badge("TOP PERFORMER","ok"),"ok":badge("ON TRACK","ok"),"good":badge("GOOD START","ok"),"new":badge("NEW","info"),
            "rem":badge("REMINDER","rem"),"w1":badge("WARNING 1","w"),"w2":badge("WARNING 2","w"),"w3":badge("WARNING 3","w"),
            "w4":badge("FINAL WARNING","final"),"review":badge("MANAGEMENT REVIEW","review"),"none":badge("NO ACTIVITY","info"),
            "noleads":badge("NO LEADS","info"),"absent":badge("ABSENT / LEAVE","info")}.get(code, badge(code,"info"))

def team_table(rows):
    HIDE=(0,3,5)
    heads=["Role","Leads","Calls","Overdue","Converted","CRM time"]
    th="".join(f'<td align="{"left" if j==0 else "center"}" {"class=hm " if j in HIDE else ""}style="padding:9px 8px;font-weight:700;">{x}</td>' for j,x in enumerate(heads))
    out=""
    for i,r in enumerate(rows):
        vals=[r["role"],r["leads_in"],r["calls"],r["overdue"],r["converted"],f'<span style="white-space:nowrap">{E(r["crm_time"])}</span>']
        bg = "#FDF2F2" if r["status"] in ("w1","w2","w3","w4","review") else (SOFT if i%2 else "#fff")
        cells="".join(f'<td align="{"left" if j==0 else "center"}" {"class=hm " if j in HIDE else ""}style="padding:8px;border-bottom:1px solid {LINE};{"color:"+GREY+";font-size:11px;" if j==0 else ""}">{v if j==5 else E(v)}</td>' for j,v in enumerate(vals))
        out+=f'<tr style="background:{bg};"><td style="padding:8px;border-bottom:1px solid {LINE};font-weight:600;">{E(r["name"])}</td>{cells}<td style="padding:8px;border-bottom:1px solid {LINE};">{st(r["status"])}</td></tr>'
    return f'''<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="tbl" style="font-size:12px;border:1px solid {LINE};border-collapse:separate;border-radius:8px;overflow:hidden;">
<tr style="{GRAD}color:#fff;"><td style="padding:9px 8px;font-weight:700;">Team member</td>{th}<td style="padding:9px 8px;font-weight:700;">Status</td></tr>{out}</table>'''

def office_card(o, third=False):
    color, bg = {"HIGH PRIORITY":(RED,"#FDE4E6"),"WATCH":(AMBER,"#FFF6E8"),"STABLE":(GREEN,"#E7F7EE")}.get(o["verdict"],(GREY,"#EEF0F2"))
    r = "".join(f'<tr><td style="padding:6px 0;color:{GREY};font-size:12px;border-bottom:1px solid {LINE};">{E(k)}</td><td align="right" style="padding:6px 0;font-weight:700;font-size:12px;border-bottom:1px solid {LINE};">{E(v)}</td></tr>' for k,v in o["rows"])
    w = "31.9%;margin:0 0.7% 10px" if third else "48.5%;margin:0 0.7% 10px"
    return f'''<div class="{"third" if third else "half"}" style="display:inline-block;box-sizing:border-box;vertical-align:top;width:{w};background:#fff;border:1px solid {LINE};border-top:4px solid {color};border-radius:10px;padding:14px 16px;text-align:left;{FONT}">
<div style="font-size:15px;font-weight:800;color:{DEEP};">{o["flag"]} {E(o["name"])}</div>
<div style="margin:6px 0 10px;"><span style="display:inline-block;background:{bg};color:{color};font-size:11px;font-weight:800;padding:3px 10px;border-radius:999px;letter-spacing:.5px;">{E(o["verdict"])}</span></div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">{r}</table></div>'''

def target_cards(T, month_label):
    """T: [{flag, name, target, mtd, day, days_left, needed_per_day, on_pace}]"""
    cards=""
    for t in T:
        pct = round(100*t["mtd"]/t["target"]) if t["target"] else 0
        col = GREEN if t["on_pace"] else (AMBER if pct >= 50 else RED)
        tag = badge("ON PACE","ok") if t["on_pace"] else badge("BEHIND PACE","w")
        cards += f'''<div class="third" style="display:inline-block;box-sizing:border-box;vertical-align:top;width:31.9%;margin:0 0.7% 10px;background:#fff;border:1px solid {LINE};border-top:4px solid {col};border-radius:10px;padding:14px 14px 12px;text-align:left;{FONT}">
<div style="font-size:14px;font-weight:800;color:{DEEP};">{t["flag"]} {E(t["name"])}</div>
<div style="margin:8px 0 2px;"><span style="font-size:26px;font-weight:800;color:{col};">{t["mtd"]}</span><span style="font-size:14px;color:{GREY};font-weight:700;"> / {t["target"]}</span></div>
<div style="font-size:11px;color:{GREY};margin-bottom:6px;">retained in {E(month_label)} · {pct}%</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="background:#EFE3E4;border-radius:6px;height:10px;font-size:0;line-height:0;"><div style="width:{max(2,min(pct,100))}%;background:{col};height:10px;border-radius:6px;"></div></td></tr></table>
<div style="font-size:12px;line-height:1.6;margin-top:8px;color:#374151;">On report day: <b>{t["day"]}</b> retained<br>Still needed: <b>{max(0,t["target"]-t["mtd"])}</b><br>Pace needed: <b>{t["needed_per_day"]}/day</b> · {t["days_left"]} working day(s) left</div>
<div style="margin-top:8px;">{tag}</div></div>'''
    tot_t = sum(t["target"] for t in T); tot_m = sum(t["mtd"] for t in T)
    tp = round(100*tot_m/tot_t) if tot_t else 0
    return (f'<div style="font-size:0;text-align:center;">{cards}</div>'
            f'<p style="margin:4px 0 0;font-size:13px;line-height:1.7;"><b>All offices: {tot_m} / {tot_t}</b> retained ({tp}%). '
            f'Retained = Initial Payment Confirmation "Yes" with Date Confirmation in this month, credited to the branch of the deal’s Counselor Owner.</p>')

def boss_email(d):
    k=d["kpis"]
    body = kpis([(k.get("leads_assigned", k.get("new_leads")),"Leads assigned",DEEP),(k["calls"],"Calls completed",DEEP),(k["converted"],"Converted to deals",GREEN),(k["retained"],"Retained (paid)",GREEN),(k["warnings"],"Warnings issued",AMBER)])
    body += section(f'''<p style="margin:0 0 12px;">Dear Boota Sir and Gurjot Sir,</p>
<p style="margin:0 0 14px;">Here is today's Zoho CRM performance report for the sales team. Each team member will also get their own email tomorrow morning (India 9:30 AM IST, Canada 9:30 AM PT) with their pending leads and direct CRM links.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:{SOFT};border:1px solid {LINE};border-radius:8px;"><tr><td style="padding:12px 14px;font-size:12px;line-height:1.7;">
<b style="color:{DEEP};">Roles covered in this report</b><br>🇮🇳 <b>India</b> (IST): Counselor · OTC<br>🇨🇦 <b>Canada</b> (PT): Manager Canada Team · Sales Canada Team</td></tr></table>''')
    body += section(alert('<b style="color:'+RED+';font-size:14px;">⚡ Decisions needed today</b><br>' + "<br>".join(f"<b>{i}.</b> {t}" for i,t in enumerate(d["decisions"],1))))
    if d.get("targets"):
        body += section(h(f"🏁 Monthly retainment targets – {E(d.get('month_label',''))}") + target_cards(d["targets"], d.get("month_label","")) + (f'<p style="margin:6px 0 0;font-size:12px;color:{GREY};">{d["target_note"]}</p>' if d.get("target_note") else ""))
    body += section(h("🎯 Which office needs more focus") + '<div style="font-size:0;text-align:center;">' + "".join(office_card(o, len(d["offices"])==3) for o in d["offices"]) + f'</div><p style="margin:4px 0 0;font-size:13px;line-height:1.7;">{d["focus_text"]}</p>')
    body += section(h("🇮🇳 India team scorecard (IST)") + team_table(d["india"]) + f'<p style="margin:6px 0 0;font-size:11px;color:{GREY};">Converted = new deals created that day. Retained = Initial Payment Confirmation "Yes" with Date Confirmation that day (by Counselor Owner). CRM time = first to last CRM action.</p>')
    body += section(h("🇨🇦 Canada team scorecard (PT)") + team_table(d["canada"]))
    body += section(h("💡 Key insights") + numbered(d["insights"]))
    rep = d.get("repeat") or []
    body += section(h("🔁 Repeated mistakes after being told") + (numbered(rep) if rep else f'<p style="margin:0;font-size:13px;color:#374151;">No one repeated a mistake after a reminder or warning.</p>'))
    if d.get("termination"):
        body += section(alert('<b style="color:'+RED+';font-size:14px;">🛑 Management review / termination recommended</b><br>' + "<br>".join(d["termination"]) + '<br><i>A termination letter has been saved as a draft for approval. Nothing has been sent to the employee.</i>'))
    body += section(f'<p style="margin:6px 0 22px;font-size:13px;">Regards,<br><b>Mannveer Singh</b><br><span style="color:{GREY};">CRM Administration · Surrey Immigration Consultancy</span></p>')
    return shell("Daily Sales Team CRM Report", E(d["date_label"]), body, 680)

if __name__ == "__main__":
    mode, src, out = sys.argv[1], sys.argv[2], sys.argv[3]
    data = json.load(open(src))
    if mode == "staff":
        os.makedirs(out, exist_ok=True)
        for u in data["staff"]:
            u.setdefault("date_label", data.get("date_label",""))
            open(os.path.join(out, f'{u["user_id"]}.html'),"w").write(staff_email(u))
        print(f'{len(data["staff"])} staff emails written to {out}')
    else:
        open(out,"w").write(boss_email(data)); print("boss email written to", out)
