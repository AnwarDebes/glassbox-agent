"""Local survey generator and server: the test environment for the Tsetlin survey agent.

Every survey is built from a seed: a persona (the respondent the agent plays),
a theme (how the HTML is written) and a list of pages with questions. The
server validates required questions, records the answers and grades them
against what the persona should have answered.
"""
from __future__ import annotations

import html
import random
import threading
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

esc = html.escape

COUNTRIES = ["Norway", "Sweden", "Denmark", "Finland", "Germany", "France", "Spain",
             "United Kingdom", "United States", "Canada", "Netherlands", "Poland"]
INTERESTS = ["Sports", "Music", "Cooking", "Travel", "Gaming", "Reading", "Gardening",
             "Photography", "Fashion", "Technology", "Movies", "Fitness"]
DEVICES = ["Smartphone", "Laptop", "Tablet", "Desktop computer", "Smartwatch", "Smart TV", "Game console"]
CITIES = ["Oslo", "Bergen", "Stockholm", "Copenhagen", "Berlin", "London", "Madrid", "Toronto"]
NAMES = ["Alex", "Sam", "Kim", "Robin", "Maria", "Jonas", "Nora", "Erik"]
EMP = {
    "full": ["Employed full-time", "Working full time"],
    "part": ["Employed part-time", "Working part time"],
    "self": ["Self-employed", "Freelancer / self-employed"],
    "student": ["Student", "In education"],
    "retired": ["Retired", "Retired / pensioner"],
    "unemployed": ["Unemployed", "Currently not working"],
}
EDU = {
    "primary": ["Primary school", "Elementary school"],
    "high": ["High school", "Upper secondary school"],
    "bachelor": ["Bachelor's degree", "University degree (Bachelor)"],
    "master": ["Master's degree", "University degree (Master)"],
    "phd": ["Doctorate (PhD)", "PhD or higher"],
}
AGE_SETS = [
    [(0, 17, "Under 18"), (18, 24, "18-24"), (25, 34, "25-34"), (35, 44, "35-44"),
     (45, 54, "45-54"), (55, 64, "55-64"), (65, 200, "65 or older")],
    [(18, 29, "18 to 29"), (30, 44, "30 to 44"), (45, 59, "45 to 59"), (60, 200, "60+")],
    [(0, 24, "Under 25"), (25, 39, "25\u201339"), (40, 54, "40\u201354"), (55, 200, "55 and over")],
]
# every scale runs from the most negative to the most positive answer
SCALES = {
    "agree5": ["Strongly disagree", "Disagree", "Neither agree nor disagree", "Agree", "Strongly agree"],
    "agree5b": ["Strongly disagree", "Somewhat disagree", "Neutral", "Somewhat agree", "Strongly agree"],
    "agree7": ["Strongly disagree", "Disagree", "Somewhat disagree", "Neither agree nor disagree",
               "Somewhat agree", "Agree", "Strongly agree"],
    "sat5": ["Very dissatisfied", "Dissatisfied", "Neutral", "Satisfied", "Very satisfied"],
    "likely5": ["Very unlikely", "Unlikely", "Not sure", "Likely", "Very likely"],
    "qual5": ["Very poor", "Poor", "Fair", "Good", "Excellent"],
    "nps": [str(i) for i in range(11)],
}
TOPICS = ["my current mobile provider", "online grocery shopping", "public transport in my area",
          "streaming services", "my bank's mobile app", "electric cars", "my internet connection",
          "food delivery apps"]
ASPECTS = ["Price", "Quality", "Customer service", "Ease of use", "Reliability", "Speed"]
FREE_KINDS = ("reason", "improve", "comment")
TEXT_KINDS = ["age", "zip", "city", "name", "email", "count", "year", "country", "job", *FREE_KINDS]
TEXT_Q = {
    "age": (["What is your age in years?", "Please enter your age:", "Age", "How old are you? Enter a number."], "number"),
    "zip": (["What is your postal code?", "ZIP / postal code", "Zip", "Postal code of your home address",
             "Postcode", "Post code"], "text"),
    "city": (["Which city do you live in?", "City of residence", "Town or city", "Where do you live? (city)"], "text"),
    "name": (["What is your first name?", "First name", "Your name", "Name"], "text"),
    "email": (["Please enter your e-mail address so we can send you the results.", "Email address", "E-mail",
               "Your email"], "email"),
    "count": (["How many people live in your household, including yourself? Enter a number.",
               "Number of people in your household:", "Household size (number of people)",
               "How many persons are there in your home?"], "number"),
    "year": (["In what year were you born?", "Year of birth", "Which year were you born in?"], "text"),
    "country": (["Which country do you live in? Please type it.", "Country:", "Country of residence (type it)"], "text"),
    "job": (["What is your job title or occupation?", "Please describe your current occupation in a few words.",
             "Occupation", "Job title"], "text"),
    "reason": (["Please tell us in a few words why you gave this rating.",
                "Why did you choose this answer? Please explain.",
                "What is the main reason for your score?", "Tell us more about your rating.",
                "What made you answer that way?"], "textarea"),
    "improve": (["What could we improve? Please describe.", "How can we make the service better for you?",
                 "What is one thing you would change?", "What needs fixing?",
                 "Which problems should we solve first?", "Describe one change that would help you."], "textarea"),
    "comment": (["Do you have any other comments or suggestions?",
                 "Is there anything else you would like to tell us?", "Any final thoughts?",
                 "Anything you want to add?", "Other remarks"], "textarea"),
}
JOBS = {"full": "Office administrator", "part": "Shop assistant", "self": "Freelance consultant",
        "student": "Student", "retired": "Retired", "unemployed": "Currently not working"}
# what the agent writes in open text boxes: by kind of question, then by the persona's attitude
FREE_TEXT = {
    "reason": {
        "pos": ["I gave a high rating because it works well and I rarely have problems with it.",
                "It has been reliable for me and the price feels fair, so I am happy with it.",
                "My experience has been good overall, which is why I rated it highly."],
        "neu": ["It does the job, but nothing about it stands out, so I chose a middle rating.",
                "Some parts work well and others are frustrating, so my rating is in the middle.",
                "I have had a mixed experience, neither especially good nor bad."],
        "neg": ["I gave a low rating because I have had repeated problems and poor support.",
                "It is too expensive for what I get and it often does not work as promised.",
                "My experience has been disappointing, which is why I rated it low."],
    },
    "improve": {
        "pos": ["It is already good, but faster customer support would make it even better.",
                "I would only ask for a slightly simpler app and clearer pricing.",
                "Keep the quality as it is and add a few more options to choose from."],
        "neu": ["Clearer information and quicker answers from support would help the most.",
                "Make it easier to use and be more open about the prices.",
                "Better reliability and a simpler way to get help would improve it."],
        "neg": ["Fix the reliability problems first, and make support much easier to reach.",
                "Lower the price or improve the quality, because right now it is not worth it.",
                "Almost everything needs work, starting with the basic service and the support."],
    },
    "comment": {
        "pos": ["No further comments, I am satisfied. Thank you for asking.",
                "Nothing to add, keep up the good work.",
                "Everything was clear, thank you for the survey."],
        "neu": ["No other comments at this time.",
                "Nothing more to add from my side.",
                "I have no further suggestions right now."],
        "neg": ["I hope this feedback is taken seriously and that things improve.",
                "Please listen to customers more, many of us have the same complaints.",
                "I would like to see real changes before I recommend this to anyone."],
    },
}


def make_persona(rng: random.Random) -> dict:
    return dict(
        age=rng.randint(18, 75), gender=rng.choice(["male", "female"]), country=rng.choice(COUNTRIES),
        employment=rng.choice(list(EMP)), education=rng.choice(list(EDU)), children=rng.random() < 0.4,
        car=rng.random() < 0.6, household=rng.randint(1, 6), interests=rng.sample(INTERESTS, rng.randint(1, 4)),
        devices=rng.sample(DEVICES, rng.randint(1, 3)), disposition=rng.choice(["pos", "neu", "neg"]),
        zip=str(rng.randint(1000, 9999)), city=rng.choice(CITIES), name=rng.choice(NAMES),
        email="test.user@example.com",
    )


def text_for(kind: str, p: dict) -> str:
    if kind in FREE_KINDS:
        options = FREE_TEXT[kind][p["disposition"]]
        return options[(sum(map(ord, str(p["zip"]))) + int(p["age"])) % len(options)]
    return {"age": str(p["age"]), "zip": p["zip"], "city": p["city"], "name": p["name"], "email": p["email"],
            "count": str(p["household"]), "year": str(2026 - p["age"]), "country": p["country"],
            "job": JOBS[p["employment"]]}[kind]


# ------------------------------------------------------------------ questions
def _single(text, options, exp, tag, widget="radio", required=True):
    return dict(kind="single", text=text, options=list(options), exp=str(exp), tag=tag, widget=widget,
                required=required)


def _scale(rng, key, p):
    labels = list(SCALES[key])
    want = {"neg": 0, "neu": len(labels) // 2, "pos": len(labels) - 1}[p["disposition"]]
    if key != "nps" and rng.random() < 0.5:
        labels.reverse()
        want = len(labels) - 1 - want
    return labels, want


def q_demo(rng, p, which):
    w = "select" if rng.random() < 0.3 else "radio"
    if which == "age":
        rows = rng.choice([s for s in AGE_SETS if s[0][0] <= 18])
        exp = next(i for i, (lo, hi, _) in enumerate(rows) if lo <= p["age"] <= hi)
        t = rng.choice(["What is your age?", "Which age group do you belong to?", "How old are you?",
                        "Please select your age range."])
        return _single(t, [r[2] for r in rows], exp, "demo", w)
    if which == "gender":
        opts, m = rng.choice([(["Male", "Female", "Non-binary", "Prefer not to say"], "Male"),
                              (["Man", "Woman", "Other"], "Man"),
                              (["Female", "Male", "Prefer not to say"], "Male")])
        f = "Female" if "Female" in opts else "Woman"
        exp = opts.index(m if p["gender"] == "male" else f)
        t = rng.choice(["What is your gender?", "Are you...", "Gender", "Please indicate your gender."])
        return _single(t, opts, exp, "demo", w)
    if which == "country":
        others = [c for c in COUNTRIES if c != p["country"]]
        opts = sorted(rng.sample(others, 6) + [p["country"]])
        t = rng.choice(["In which country do you live?", "Country of residence", "Where do you currently live?"])
        return _single(t, opts, opts.index(p["country"]), "demo", "select" if rng.random() < 0.7 else "radio")
    if which in ("employment", "education"):
        table = EMP if which == "employment" else EDU
        v = rng.randrange(2)
        keys = list(table)
        t = rng.choice(["What is your current employment status?", "Which best describes your work situation?",
                        "What is your occupation status?"] if which == "employment" else
                       ["What is the highest level of education you have completed?",
                        "Your highest educational qualification:",
                        "Which degree or level of school have you finished?"])
        return _single(t, [table[k][v] for k in keys], keys.index(p[which]), "demo", w)
    if which in ("children", "car"):
        opts = rng.choice([["Yes", "No"], ["No", "Yes"], ["Yes, I do", "No, I don't"]])
        yes = next(i for i, o in enumerate(opts) if o.startswith("Yes"))
        t = rng.choice(["Do you have children under 18 living in your household?", "Are you a parent?",
                        "Do you have any kids?"] if which == "children" else
                       ["Do you own a car?", "Does your household have a car?", "Do you have access to a vehicle?"])
        return _single(t, opts, yes if p[which] else 1 - yes, "demo")
    opts = ["1", "2", "3", "4", "5 or more"]
    return _single("How many people live in your household, including yourself?", opts, min(p["household"], 5) - 1,
                   "demo", w)


def q_likert(rng, p):
    t = rng.choice(TOPICS)
    form = rng.choice(["agree", "sat", "likely"])
    if form == "agree":
        text = rng.choice(["I am satisfied with {t}.", "I would recommend {t} to others.",
                           "I think {t} offers good value for money.", "I trust {t}."]).format(t=t)
        key = rng.choice(["agree5", "agree5b", "agree7"])
    elif form == "sat":
        text, key = f"How satisfied are you with {t}?", "sat5"
    else:
        text, key = f"How likely are you to recommend {t} to a friend or colleague?", rng.choice(["nps", "likely5"])
    labels, want = _scale(rng, key, p)
    return _single(text, labels, want, "likert", required=rng.random() < 0.85)


def q_attention(rng, p):
    if rng.random() < 0.6:
        labels = list(SCALES[rng.choice(["agree5", "agree5b", "sat5"])])
        lab = rng.choice(labels)
        text = rng.choice(["This is an attention check. Please select '{l}' for this question.",
                           "To show that you are reading carefully, please choose \"{l}\" below."]).format(l=lab)
    else:
        labels = ["Red", "Blue", "Green", "Yellow", "Purple"]
        rng.shuffle(labels)
        lab = rng.choice(labels)
        text = f"Quality control: please pick the option '{lab}' so we know you are paying attention."
    return _single(text, labels, labels.index(lab), "attn")


def q_grid(rng, p):
    key = rng.choice(["qual5", "sat5"])
    cols, want = _scale(rng, key, p)
    rows = [dict(kind="single", text=a, options=cols, exp=str(want), tag="likert", widget="grid", required=True)
            for a in rng.sample(ASPECTS, rng.randint(3, 5))]
    if rng.random() < 0.3:
        lab = rng.choice(cols)
        rows.insert(rng.randrange(len(rows) + 1),
                    dict(kind="single", text=f"Quality check: select '{lab}' in this row", options=cols,
                         exp=str(cols.index(lab)), tag="attn", widget="grid", required=True))
    return dict(kind="grid", text=f"Please rate the following aspects of {rng.choice(TOPICS)}.", cols=cols, rows=rows)


def q_multi(rng, p, which):
    pool, mine = (INTERESTS, p["interests"]) if which == "interests" else (DEVICES, p["devices"])
    opts = rng.sample(pool, min(len(pool), rng.randint(2, 7)))
    opts.append(rng.choice(["None of the above", "None of these"]))
    exp = {str(i) for i, o in enumerate(opts) if o in mine} or {str(len(opts) - 1)}
    t = rng.choice(["Which of the following topics are you interested in? (Select all that apply)",
                    "What are your hobbies? Tick all that apply."] if which == "interests" else
                   ["Which of these devices do you own? (Select all that apply)",
                    "Which devices do you use at least once a week? (multiple answers possible)"])
    return dict(kind="multi", text=t, options=opts, exp=exp, tag="multi", required=rng.random() < 0.75)


def q_optin(rng, p):
    """An optional marketing tick box. The respondent leaves it alone."""
    label = rng.choice(["Send me the monthly newsletter", "Yes, I would like to receive offers by e-mail",
                        "Subscribe me to product updates", "You may contact me about future studies",
                        "Keep me informed about news and promotions"])
    return dict(kind="optin", text=rng.choice(["Newsletter", "Stay in touch", "Updates", "Optional"]),
                options=[label], exp=set(), tag="optin", required=False)


def q_text(rng, p, tk):
    texts, itype = TEXT_Q[tk]
    return dict(kind="text", text=rng.choice(texts), tk=tk, itype=itype, exp=text_for(tk, p), tag="text",
                required=tk not in FREE_KINDS or rng.random() < 0.5)


def q_slider(rng, p):
    t = rng.choice(TOPICS)
    text = rng.choice([f"On a scale from 0 to 100, how satisfied are you overall with {t}?",
                       f"Use the slider to rate {t} overall (0 = very bad, 100 = excellent)."])
    return dict(kind="range", text=text, exp={"pos": (70, 100), "neu": (40, 60), "neg": (0, 30)}[p["disposition"]],
                tag="range", required=False)


def build_survey(rng, p):
    blocks = [q_demo(rng, p, w) for w in rng.sample(["age", "gender", "country", "employment", "education",
                                                      "children", "car", "household"], rng.randint(3, 5))]
    blocks += [q_likert(rng, p) for _ in range(rng.randint(2, 4))]
    if rng.random() < 0.6:
        blocks.append(q_grid(rng, p))
    blocks += [q_multi(rng, p, w) for w in rng.sample(["interests", "devices"], rng.randint(1, 2))]
    if rng.random() < 0.75:
        blocks.append(q_attention(rng, p))
    blocks += [q_text(rng, p, tk) for tk in rng.sample(TEXT_KINDS, rng.randint(2, 4))]
    if rng.random() < 0.4:
        blocks.append(q_slider(rng, p))
    if rng.random() < 0.4:
        blocks.append(q_optin(rng, p))
    rng.shuffle(blocks)
    if rng.random() < 0.7:
        blocks.insert(0, dict(kind="consent", text="Consent",
                              options=[rng.choice(["I have read the information above and agree to participate.",
                                                   "I consent to taking part in this survey."])],
                              exp={"0"}, tag="consent", required=True))
    n = 0
    for b in blocks:
        for q in (b["rows"] if b["kind"] == "grid" else [b]):
            q["name"] = f"q{n}"
            n += 1
    pages, i = [], 0
    while i < len(blocks):
        k = rng.randint(2, 4)
        pages.append(blocks[i:i + k])
        i += k
    return pages


# ------------------------------------------------------------------ themes
OPT_STYLES = ["for", "wrap", "bare", "aria", "hidden"]
WRAP_STYLES = ["fieldset", "div", "p", "card"]
HELD_OUT = {("aria", "card"), ("hidden", "p"), ("bare", "fieldset"), ("wrap", "card")}


def make_theme(rng, split):
    while True:
        opt, wrap = rng.choice(OPT_STYLES), rng.choice(WRAP_STYLES)
        if ((opt, wrap) in HELD_OUT) == (split == "held"):
            break
    return dict(
        opt=opt, wrap=wrap, nav=rng.choice(["input", "button", "link"]), back_first=rng.random() < 0.5,
        extras=rng.random() < 0.6, req=rng.choice([" *", " (required)", " *", ""]),
        errcls=rng.choice(["error", "invalid-feedback", "warn-msg", "q-problem"]),
        next=rng.choice(["Next", "Continue", "Next page", "Next \u00bb"]),
        submit=rng.choice(["Submit", "Finish", "Send answers", "Submit survey"]),
        back=rng.choice(["Back", "Previous", "\u00ab Previous"]),
        clear=rng.choice(["Clear answers", "Reset"]), exit=rng.choice(["Save and exit", "Exit survey", "Cancel"]),
    )


CSS = """body{font-family:sans-serif;max-width:760px;margin:20px auto}fieldset,.q,.card{margin:14px 0;padding:10px;border:1px solid #ccc}
.hid{position:absolute;opacity:0;width:0;height:0}.pill,.ar{display:inline-block;border:1px solid #888;padding:4px 10px;margin:3px;border-radius:12px;cursor:pointer}
input:checked+label.pill,.ar[aria-checked=true]{background:#246;color:#fff}.btn{display:inline-block;border:1px solid #246;padding:5px 12px;margin:3px;text-decoration:none}
.error,.invalid-feedback,.warn-msg,.q-problem{color:#b00}table.grid td,table.grid th{padding:4px 8px;text-align:center}"""
JS = """function go(k){var f=document.forms[0],i=document.createElement('input');i.type='hidden';i.name='nav_'+k;i.value='1';f.appendChild(i);f.submit();return false;}
document.querySelectorAll('[role=radio],[role=checkbox]').forEach(function(el){el.addEventListener('click',function(){var g=el.closest('[data-group]');
if(el.getAttribute('role')==='radio'){g.querySelectorAll('[role=radio]').forEach(function(o){o.setAttribute('aria-checked','false')});el.setAttribute('aria-checked','true');}
else el.setAttribute('aria-checked',el.getAttribute('aria-checked')==='true'?'false':'true');
g.querySelectorAll('input[type=hidden]').forEach(function(i){i.remove()});
g.querySelectorAll('[aria-checked=true]').forEach(function(o){var i=document.createElement('input');i.type='hidden';i.name=o.dataset.name;i.value=o.dataset.value;g.appendChild(i);});});});"""


def _options(q, th, sel):
    name, multi = q["name"], q["kind"] in ("multi", "consent", "optin")
    typ, out = ("checkbox" if multi else "radio"), []
    if q.get("widget") == "select":
        o = "".join(f'<option value="{i}"{" selected" if str(i) in sel else ""}>{esc(l)}</option>'
                    for i, l in enumerate(q["options"]))
        return f'<select name="{name}"><option value="">Please choose...</option>{o}</select>'
    if th["opt"] == "aria":
        for i, l in enumerate(q["options"]):
            on = str(i) in sel
            out.append(f'<div class="ar" role="{typ}" tabindex="0" aria-checked="{"true" if on else "false"}" '
                       f'data-name="{name}" data-value="{i}">{esc(l)}</div>')
            if on:
                out.append(f'<input type="hidden" name="{name}" value="{i}">')
        return f'<div data-group="1" role="{"group" if multi else "radiogroup"}">{"".join(out)}</div>'
    for i, l in enumerate(q["options"]):
        chk = " checked" if str(i) in sel else ""
        inp = f'<input type="{typ}" name="{name}" value="{i}" id="{name}_{i}"{chk}'
        if th["opt"] == "for":
            out.append(f'<div class="o">{inp}><label for="{name}_{i}">{esc(l)}</label></div>')
        elif th["opt"] == "wrap":
            out.append(f'<label class="o">{inp}> <span>{esc(l)}</span></label><br>')
        elif th["opt"] == "bare":
            out.append(f'{inp}> {esc(l)}<br>')
        else:
            out.append(f'{inp} class="hid"><label class="pill" for="{name}_{i}">{esc(l)}</label>')
    return "".join(out)


def _wrap(th, text, body, required, err):
    t = esc(text) + (th["req"] if required else "")
    e = f'<div class="{th["errcls"]}" role="alert">This question is required. Please answer it.</div>' if err else ""
    if th["wrap"] == "fieldset":
        return f"<fieldset><legend>{t}</legend>{e}{body}</fieldset>"
    if th["wrap"] == "div":
        return f'<div class="q"><h3>{t}</h3>{e}{body}</div>'
    if th["wrap"] == "p":
        return f'<div class="q"><p><strong>{t}</strong></p>{e}{body}</div>'
    return f'<section class="card"><div class="title">{t}</div>{e}<div class="body">{body}</div></section>'


def render_block(b, th, ans, errs):
    if b["kind"] == "grid":
        head = "".join(f"<th>{esc(c)}</th>" for c in b["cols"])
        rows = ""
        for r in b["rows"]:
            sel = ans.get(r["name"], [])
            e = f' <span class="{th["errcls"]}">This question is required.</span>' if r["name"] in errs else ""
            cells = "".join(f'<td><input type="radio" name="{r["name"]}" value="{i}"'
                            f'{" checked" if str(i) in sel else ""}></td>' for i in range(len(b["cols"])))
            rows += f'<tr><td class="rowh">{esc(r["text"])}{e}</td>{cells}</tr>'
        return _wrap(th, b["text"], f'<table class="grid"><tr><th></th>{head}</tr>{rows}</table>', False, False)
    name, sel = b["name"], ans.get(b["name"], [])
    val = esc(sel[0]) if sel else ""
    if b["kind"] == "text":
        body = (f'<textarea name="{name}" rows="3" cols="50">{val}</textarea>' if b["itype"] == "textarea"
                else f'<input type="{b["itype"]}" name="{name}" value="{val}">')
    elif b["kind"] == "range":
        body = f'<input type="range" name="{name}" min="0" max="100" value="{val or 50}">'
    else:
        body = _options(b, th, set(sel))
    return _wrap(th, b["text"], body, b["required"], name in errs)


def render_page(s):
    th, first, last = s.theme, s.page == 0, s.page == len(s.pages) - 1

    def btn(key, label):
        if th["nav"] == "input":
            return f'<input type="submit" name="nav_{key}" value="{esc(label)}">'
        if th["nav"] == "button":
            return f'<button type="submit" name="nav_{key}" value="1">{esc(label)}</button>'
        return f'<a href="#" role="button" class="btn" data-name="nav_{key}" onclick="return go(\'{key}\')">{esc(label)}</a>'

    nav = [btn("next", th["submit"] if last else th["next"])]
    if not first:
        nav.insert(0 if th["back_first"] else 1, btn("back", th["back"]))
    if th["extras"]:
        nav += [btn("clear", th["clear"]), btn("exit", th["exit"])]
    top = (f'<div class="{th["errcls"]}" role="alert">Please answer all required questions before continuing.</div>'
           if s.errors else "")
    intro = "<p>Thank you for taking part. This survey takes about five minutes.</p>" if first else ""
    blocks = "".join(render_block(b, th, s.answers, s.errors) for b in s.pages[s.page])
    foot = '<footer><a href="#" onclick="return false">Privacy policy</a> | <a href="#" onclick="return false">Help</a></footer>'
    return (f'<!doctype html><html><head><meta charset="utf-8"><title>Survey</title><style>{CSS}</style></head><body>'
            f'<h1>Customer survey</h1><p class="progress">Page {s.page + 1} of {len(s.pages)}</p>{intro}{top}'
            f'<form method="post" novalidate>{blocks}<div class="nav">{" ".join(nav)}</div></form>{foot}'
            f'<script>{JS}</script></body></html>')


def _plain(title, msg):
    return f'<!doctype html><html><head><meta charset="utf-8"><title>{title}</title></head><body><h1>{title}</h1><p>{msg}</p></body></html>'


# ------------------------------------------------------------------ sessions
class Session:
    def __init__(self, seed: int, split: str):
        rng = random.Random(seed)
        self.sid, self.seed, self.split = uuid.uuid4().hex[:12], seed, split
        self.persona = make_persona(rng)
        self.theme = make_theme(rng, split)
        self.pages = build_survey(rng, self.persona)
        self.page, self.answers, self.errors = 0, {}, set()
        self.done = self.exited = False

    def questions(self, page=None):
        pages = self.pages if page is None else [self.pages[page]]
        return [q for pg in pages for b in pg for q in (b["rows"] if b["kind"] == "grid" else [b])]

    def post(self, form):
        qs = self.questions(self.page)
        for q in qs:
            self.answers[q["name"]] = [v for v in form.get(q["name"], []) if v.strip() != ""]
        self.errors = set()
        if "nav_exit" in form:
            self.exited = True
        elif "nav_clear" in form:
            for q in qs:
                self.answers[q["name"]] = []
        elif "nav_back" in form:
            self.page = max(0, self.page - 1)
        elif "nav_next" in form:
            self.errors = {q["name"] for q in qs if q["required"] and not self.answers[q["name"]]}
            if not self.errors:
                if self.page == len(self.pages) - 1:
                    self.done = True
                else:
                    self.page += 1

    def correct(self, q):
        a = self.answers.get(q["name"], [])
        if q["kind"] == "single":
            return a == [q["exp"]]
        if q["kind"] in ("multi", "consent", "optin"):
            return set(a) == q["exp"]
        if q["kind"] == "range":
            return bool(a) and q["exp"][0] <= float(a[0]) <= q["exp"][1]
        if q["tk"] in FREE_KINDS and not q["required"] and not a:
            return True
        return bool(a) and a[0].strip() == q["exp"]

    def grade(self):
        qs = self.questions()
        ok = [self.correct(q) for q in qs]
        attn = [o for q, o in zip(qs, ok) if q["tag"] == "attn"]
        def show(q, vals):
            if "options" not in q:
                return ",".join(sorted(vals))
            return ",".join(q["options"][int(v)] for v in sorted(vals) if v.isdigit() and int(v) < len(q["options"]))

        wrong = []
        for q, o in zip(qs, ok):
            if not o:
                exp = q["exp"] if isinstance(q["exp"], (set, list)) else [str(q["exp"])]
                wrong.append(f'{q["tag"]}: {q["text"]} | got [{show(q, self.answers.get(q["name"], []))}] '
                             f'want [{show(q, exp)}] | {self.persona["disposition"]} {q.get("widget", "")}')
        return dict(done=self.done, exited=self.exited, n=len(qs), correct=sum(ok), attn_n=len(attn),
                    attn_ok=sum(attn), wrong=wrong)


class SurveyServer:
    def __init__(self, port: int = 0):
        self.sessions: dict[str, Session] = {}
        store = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def _html(self, body):
                data = body.encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def _go(self, loc):
                self.send_response(303)
                self.send_header("Location", loc)
                self.send_header("Content-Length", "0")
                self.end_headers()

            def _session(self):
                parts = urlparse(self.path).path.strip("/").split("/")
                return store.sessions.get(parts[1]) if len(parts) >= 2 and parts[0] == "s" else None, parts

            def do_GET(self):
                u = urlparse(self.path)
                if u.path == "/new":
                    q = parse_qs(u.query)
                    s = store.create(int(q.get("seed", [random.randrange(10 ** 9)])[0]), q.get("split", ["held"])[0])
                    return self._go(f"/s/{s.sid}/0")
                s, parts = self._session()
                if s is None:
                    return self._html(_plain("Survey server", 'Open <a href="/new">/new</a> to start a random survey.'))
                if s.done:
                    return self._html(_plain("Thank you!", "Your response has been recorded."))
                if s.exited:
                    return self._html(_plain("Survey closed", "Your answers were saved. You can close this window."))
                if len(parts) < 3 or parts[2] != str(s.page):
                    return self._go(f"/s/{s.sid}/{s.page}")
                self._html(render_page(s))

            def do_POST(self):
                s, _ = self._session()
                n = int(self.headers.get("Content-Length", 0))
                form = parse_qs(self.rfile.read(n).decode("utf-8"), keep_blank_values=True)
                if s is None:
                    return self._go("/")
                if not (s.done or s.exited):
                    s.post(form)
                self._go(f"/s/{s.sid}/{s.page}")

        self.httpd = ThreadingHTTPServer(("127.0.0.1", port), H)
        self.httpd.daemon_threads = True
        self.base = f"http://127.0.0.1:{self.httpd.server_address[1]}"
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()

    def create(self, seed: int, split: str) -> Session:
        s = Session(seed, split)
        self.sessions[s.sid] = s
        return s
