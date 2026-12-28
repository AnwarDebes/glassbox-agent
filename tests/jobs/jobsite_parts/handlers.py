"""What the server does for each application flow.

A handler takes (site, req, ad, rest) and returns a Reply. rest is what follows
the job number in the address, for example "/step/2".
"""
import copy
import io
import json
import random
import re
import secrets
import time
import urllib.parse
import zipfile

from .board import date_words, place_text
from .flows import COUNTRIES, DOC_TYPES, FLOWS, LANGUAGES, check, check_field, honeypots, question_fields, say, typed_date
from .render import FormState, esc, render


class Reply:
    def __init__(self, body="", status=200, kind="text/html; charset=utf-8", headers=()):
        self.body = body.encode("utf-8") if isinstance(body, str) else body
        self.status, self.kind, self.headers = status, kind, list(headers)


def page(html, status=200, headers=()):
    return Reply(html, status, headers=headers)


def go(url, headers=()):
    return Reply("", 303, headers=[("Location", url), *headers])


def js(data, status=200):
    return Reply(json.dumps(data, ensure_ascii=False), status, "application/json; charset=utf-8")


# ----------------------------------------------------------------- helpers

def fields_of(ad):
    fields = FLOWS[ad["form"]]["fields"]
    return question_fields(ad.get("questions")) + fields if ad["form"] == "screening" else fields


def try_send(site, ad, fields, values, files, more_errors=None):
    """Checks a finished form. Returns (errors, message, application or None) and remembers the attempt."""
    flow, lang = FLOWS[ad["form"]], ad["form_lang"]
    errors = check(fields, values, files, lang, flow["style"], site.today)
    errors.update(more_errors or {})
    mail = next((values.get(f["name"]) for f in fields if f["key"] == "email"), "") or ""
    refused, message, application = None, "", None
    if errors:
        refused, message = "errors", say(flow["style"], lang, "summary", n=len(errors))
    elif honeypots(fields, values):
        refused = "honeypot"
        message = "Your submission was stopped by our spam filter." if lang == "en" else "Innsendingen ble stoppet av spamfilteret vårt."
    elif site.has_applied(ad["id"], mail):
        refused, message = "duplicate", say(flow["style"], lang, "duplicate")
    else:
        application = site.record(ad, values, files, mail)
    site.attempts.append(dict(job_id=ad["id"], form_id=ad["form"], ok=application is not None, refused=refused, errors=dict(errors),
                              message=message, fields=clean(values), files=[public_file(f) for f in files], time=site.stamp()))
    return errors, message, application


BUTTONS = ("B1", "ctl00$Main$btnSend")


def clean(values):
    """The fields as received, without the site's own (they start with an underscore), its upload tokens and the name of the Send button."""
    return {k: v for k, v in values.items() if not k.startswith(("_", "type_")) and k != "file_token" and k not in BUTTONS}


def public_file(f):
    out = dict(field=f["field"], filename=f["filename"], size=f["size"], head=f["head"])
    if f.get("type"):
        out["type"] = f["type"]
    return out


def base_context(site, ad, req):
    return dict(title=esc(ad["title"]), employer=esc(ad["employer"]), place=esc(place_text(ad)), job_id=ad["id"],
                ad_url=f"{site.base_url}/job/{ad['id']}", ad_lang=ad["lang"], action=site.form_path(ad), summary="", alert="")


def state(ad, values=None, errors=None, fields=None):
    flow = FLOWS[ad["form"]]
    return FormState(fields or fields_of(ad), values, errors, ad["form_lang"], flow["error_html"], flow["error_class"])


def receipt(site, application):
    return go(f"/kvittering/{application['receipt']}")


RECEIPTS = dict(onepage="receipt_formal.html", review="receipt_formal.html", account="receipt_formal.html", phonecode="receipt_formal.html", humancheck="receipt_formal.html",
                cvfirst="receipt_warm.html", screening="receipt_warm.html", newtab="receipt_warm.html", partner="receipt_warm.html", dropzone="receipt_warm.html",
                combobox="receipt_warm.html", dates="receipt_formal.html", iframe="receipt_old.html", pastecv="receipt_old.html")


def show_receipt(site, req, token):
    application = next((a for a in site.applications if a["receipt"] == token), None)
    if not application:
        return page("<h1>404</h1>", 404)
    ad = site.ad(application["job_id"])
    full = next((str(application["fields"].get(f["name"], "")) for f in fields_of(ad) if f["key"] in ("first_name", "full_name")), "")
    context = base_context(site, ad, req)
    context.update(ref=esc(application["reference"]), mail=esc(application["email"]), first=esc(full.split(" ")[0] if full else ""))
    return page(render(RECEIPTS[ad["form"]], ad["form_lang"], context))


# --------------------------------------------- plain forms, posted and redrawn

SUMMARY = dict(combobox='<div class="cx-melding" role="alert">{}</div>', phonecode='<p class="topp-feil" role="alert">{}</p>', screening='<p class="oppsum" role="alert">{}</p>',
               dates='<div class="alarm" role="alert">{}</div>', dropzone='<div class="dz-alert" role="alert">{}</div>', account='<div class="alert" role="alert">{}</div>',
               review='<p class="rv-topp" role="alert">{}</p>', humancheck='<p class="mf" role="alert">{}</p>', partner='<div class="k-alert" role="alert">{}</div>',
               cvfirst='<p class="fl-err" role="alert">{}</p>', iframe="{}", pastecv="{}", newtab="{}")


def summary(ad, message):
    return SUMMARY.get(ad["form"], '<p role="alert">{}</p>').format(esc(message)) if message else ""


def simple(template, extra=None, more=None):
    """A form on one page that is posted to its own address. more gives errors that concern several fields at once."""
    def handler(site, req, ad, rest):
        values, errors, message = {}, {}, ""
        if req.method == "POST":
            values = req.values
            errors, message, application = try_send(site, ad, fields_of(ad), values, req.files, more and more(ad, values))
            if application:
                return receipt(site, application)
        context = base_context(site, ad, req)
        context["summary"] = summary(ad, message)
        form = state(ad, values, errors)
        if extra:
            extra(site, req, ad, context, form)
        return page(render(template, ad["form_lang"], context, form))
    return handler


def onepage(site, req, ad, rest):
    values, errors, message = {"Land": "NO"}, {}, ""
    if req.method == "POST":
        values = req.values
        errors, message, application = try_send(site, ad, fields_of(ad), values, req.files)
        if application:
            return receipt(site, application)
    context, form = base_context(site, ad, req), state(ad, values, errors)
    if message:
        rows = "".join(f'<li><a href="#feil_{re.sub(r"[^A-Za-z0-9]+", "_", name)}">{esc(text)}</a></li>' for name, text in errors.items())
        context["summary"] = f'<div class="oppsummering" role="alert" tabindex="-1"><p><b>{esc(message)}</b></p>{"<ul>" + rows + "</ul>" if rows else ""}</div>'
    return page(render("flow_onepage.html", ad["form_lang"], context, form))


def _away(ad, values):
    a, b = typed_date(values.get("away_from")), typed_date(values.get("away_to"))
    if not isinstance(a, str) and not isinstance(b, str) and b < a:
        return {"away_to": say(FLOWS["dates"]["style"], ad["form_lang"], "date_order")}
    return {}


def _viewstate(site, req, ad, context, form):
    context["viewstate"] = secrets.token_urlsafe(60)


def _questions(site, req, ad, context, form):
    out = []
    for n, q in enumerate(ad.get("questions") or []):
        star, name = " *" if q["req"] else "", q["name"]
        bad = " mangler" if name in form.errors else ""
        head = f'<h3 id="q_{name}">{esc(q["label"])}{star}</h3>'
        if q["kind"] == "radio" and n % 2 == 0:
            rows = "".join(f'<input type="radio" id="{name}_{v}" name="{name}" value="{v}" {form.mark("ch", f"{name}={v}")}><label for="{name}_{v}">{esc(t)}</label>' for v, t in q["opts"])
            body = f'<div class="knapper" role="radiogroup" aria-labelledby="q_{name}">{rows}</div>'
        else:
            kind = q["kind"]
            rows = "".join(f'<label class="svar"><input type="{kind}" name="{name}" value="{v}" {form.mark("ch", f"{name}={v}")}> {esc(t)}</label>' for v, t in q["opts"])
            body = f'<div role="{"radiogroup" if kind == "radio" else "group"}" aria-labelledby="q_{name}">{rows}</div>'
        out.append(f'<div class="sp{bad}">{head}{body}{form.mark("e", name)}</div>')
    context["questions"] = "\n".join(out)


def _lists(site, req, ad, context, form):
    k = 2 if ad["form_lang"] == "en" else 1
    fields = {f["name"]: f for f in fields_of(ad)}
    lists = {n: [dict(v=o[0], t=o[k]) for o in fields[n]["options"]] for n in ("utdanning", "oppsigelse", "kilde")}
    lists["sprak"] = [dict(v=o[0], t=o[k]) for o in LANGUAGES]
    land = form.value("land")
    many = form.values.get("sprak", [])
    kept = dict(land_tekst=next((c[k] for c in COUNTRIES if c[0] == land), ""), sprak=many if isinstance(many, list) else [many])
    context["lists"], context["kept"] = in_script(lists), in_script(kept)


def in_script(data):
    return json.dumps(data, ensure_ascii=False).replace("</", "<\\/")


def countries(req):
    """The list behind the searching country field; it answers a little late, like a real one."""
    time.sleep(0.12)
    k = 2 if req.query.get("sp") == "en" else 1
    q = req.query.get("q", "").strip().lower()
    hits = [c for c in COUNTRIES if q in c[k].lower()]
    hits.sort(key=lambda c: (not c[k].lower().startswith(q), c[k]))
    return js([dict(v=c[0], t=c[k]) for c in hits[:8]])


# ---------------------------------------------------------- CV first

def read_cv(f):
    """Finds e-mail, phone, name and links in a text or Word file. PDF files are not read."""
    name, data, text = f["filename"].lower(), f["data"], ""
    try:
        if name.endswith(".docx"):
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                xml = z.read("word/document.xml").decode("utf-8")
            text = re.sub(r"<[^>]+>", "", re.sub(r"</w:p>|<w:tab/>|<w:br/>", "\n", xml))
        elif name.endswith((".txt", ".rtf")):
            text = data.decode("utf-8", "replace")
    except (KeyError, zipfile.BadZipFile):
        pass
    found = {}
    m = re.search(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+", text)
    if m:
        found["email"] = m.group(0)
    m = re.search(r"(?:\+|00)?\d[\d ()-]{6,16}\d", text)
    if m:
        found["phone"] = m.group(0).strip()
    for line in text.splitlines()[:6]:
        if re.fullmatch(r"\s*[A-ZÆØÅ][\w'’-]+(?: [A-ZÆØÅ][\w'’.-]*){1,3}\s*", line):
            found["full_name"] = line.strip()
            break
    m = re.search(r"(?:https?://)?(?:www\.)?linkedin\.com/in/[\w-]+", text)
    if m:
        found["links[in]"] = m.group(0)
    return found


def cvfirst(site, req, ad, rest):
    lang, fields = ad["form_lang"], fields_of(ad)
    context = base_context(site, ad, req)
    en = lang == "en"
    if rest != "/2":
        errors = {}
        if req.method == "POST":
            bad = check_field(fields[0], None, req.files, site.today)
            if not bad:
                f = next(f for f in req.files if f["field"] == "resume")
                token = site.keep(dict(files=[f], values=read_cv(f)))
                return go(f"{context['action']}/2?d={token}")
            errors["resume"] = say("plain", lang, bad[0], **bad[1])
        return page(render("flow_cvfirst_1.html", lang, context, state(ad, {}, errors)))
    draft = site.drafts.get(req.query.get("d", "") or req.values.get("_draft", ""))
    if not draft:
        return go(context["action"])
    token = req.query.get("d", "") or req.values.get("_draft", "")
    values, errors, message = dict(draft["values"]), {}, ""
    if req.method == "POST":
        values = req.values
        errors, message, application = try_send(site, ad, fields, values, draft["files"])
        if application:
            return receipt(site, application)
    note = (("We found these details in your CV. Please check them." if en else "Dette fant vi i CV-en din. Se over at det stemmer.") if draft["values"]
            else ("We could not read anything from the file, so you will have to fill in the rest yourself." if en else "Vi klarte ikke å lese noe fra filen, så resten må du fylle ut selv."))
    context.update(draft=token, file_name=esc(draft["files"][0]["filename"]), restart=context["action"], read_note=note, alert=summary(ad, message), action=context["action"] + "/2")
    return page(render("flow_cvfirst_2.html", lang, context, state(ad, values, errors)))


# ------------------------------------------------------------- wizard

def _with_jobs(fields, values):
    """One set of work fields per row the person has added."""
    rows = sorted({int(m.group(1)) for m in (re.match(r"work\[(\d+)\]\.", k) for k in values) if m} - {0})
    out = []
    for f in fields:
        out.append(f)
        if f["name"] == "work[0].tasks":
            for n in rows:
                for g in fields:
                    if g["name"].startswith("work[0]."):
                        h = copy.deepcopy(g)
                        h["name"] = h["name"].replace("[0]", f"[{n}]")
                        out.append(h)
    return out


STEP_OF = {"applicant": 1, "work": 2, "nowork": 2, "edu": 3, "lang": 3, "q": 4, "doc": 5, "consent": 5}


def wizard(site, req, ad, rest):
    lang = ad["form_lang"]
    if req.method == "GET":
        return page(render("flow_wizard.html", lang, base_context(site, ad, req), state(ad)))
    fields = _with_jobs(fields_of(ad), req.values)
    if rest.startswith("/step/"):
        n = int(rest.rsplit("/", 1)[1])
        part = [f for f in fields if STEP_OF[re.split(r"[.\[]", f["name"])[0]] == n]
        errors = check(part, req.values, req.files, lang, "system", site.today)
        return js(dict(ok=not errors, errors=errors, message=say("system", lang, "summary", n=len(errors)) if errors else ""))
    errors, message, application = try_send(site, ad, fields, req.values, req.files)
    return js(dict(ok=True, ref=application["reference"]) if application else dict(ok=False, errors=errors, message=message))


# ------------------------------------------------ forms that answer with JSON

def by_script(template, extra=None):
    def handler(site, req, ad, rest):
        if req.method == "GET":
            context = base_context(site, ad, req)
            if extra:
                extra(site, req, ad, context, None)
            return page(render(template, ad["form_lang"], context, state(ad)))
        errors, message, application = try_send(site, ad, fields_of(ad), req.values, req.files)
        return js(dict(ok=True, ref=application["reference"]) if application else dict(ok=False, errors=errors, message=message))
    return handler


def _js_texts(site, req, ad, context, form):
    context["title_js"], context["employer_js"] = in_script(ad["title"]), in_script(ad["employer"])


def stepchat(site, req, ad, rest):
    lang, fields = ad["form_lang"], fields_of(ad)
    k = 2 if lang == "en" else 1
    if req.method == "GET":
        steps = [dict(name=f["name"], label=f["label"][lang], kind=f["kind"], required=f["required"], options=[[o[0], o[k]] for o in f["options"]] or None) for f in fields]
        context = base_context(site, ad, req)
        context["steps"] = in_script(steps)
        return page(render("flow_stepchat.html", lang, context))
    no_consent = {} if req.values.get("consent") != "no" else {"consent": "Without your permission we can't take the application." if lang == "en" else "Uten samtykke kan vi dessverre ikke ta imot søknaden."}
    if rest == "/svar":
        name = req.values.get("_sp", "")
        field = [f for f in fields if f["name"] == name]
        errors = check(field, req.values, req.files, lang, "friendly", site.today)
        errors.update(no_consent if name == "consent" else {})
        return js(dict(ok=not errors, error=errors.get(name, "")))
    errors, message, application = try_send(site, ad, fields, req.values, req.files, no_consent)
    return js(dict(ok=True, ref=application["reference"]) if application else dict(ok=False, errors=errors, message=message if not errors else ""))


# ------------------------------------------------------------ drop zone

def dropzone(site, req, ad, rest):
    lang, fields = ad["form_lang"], fields_of(ad)
    en, k = lang == "en", 2 if lang == "en" else 1
    if rest == "/fil":
        field = next(f for f in fields if f["name"] == "documents")
        for f in req.files:
            f["field"] = "documents"
        bad = check_field(field, None, req.files, site.today)
        if bad:
            return js(dict(error=say("plain", lang, bad[0], **bad[1])))
        return js(dict(token=site.keep(req.files[0]), name=req.files[0]["filename"], size=req.files[0]["size"]))
    values, errors, message, files = {}, {}, "", []
    if req.method == "POST":
        values = req.values
        tokens = values.get("file_token", [])
        for token in tokens if isinstance(tokens, list) else [tokens]:
            if token in site.drafts:
                files.append(dict(site.drafts[token], token=token, type=values.get("type_" + token, "")))
        more = {}
        if files and not all(f["type"] for f in files):
            more["document_type"] = "Choose a type for every document." if en else "Velg dokumenttype for alle filene."
        elif files and not any(f["type"] == "cv" for f in files):
            more["documents"] = "Your CV is missing. Mark one of the files as CV." if en else "CV-en mangler. Merk en av filene som CV."
        errors, message, application = try_send(site, ad, [f for f in fields if f["name"] != "document_type"], values, files, more)
        if application:
            return receipt(site, application)
    context = base_context(site, ad, req)
    context.update(summary=summary(ad, message), types=in_script([[d[0], d[k]] for d in DOC_TYPES]),
                   kept=in_script([dict(token=f["token"], name=f["filename"], size=f["size"], type=f["type"]) for f in files]))
    return page(render("flow_dropzone.html", lang, context, state(ad, values, errors)))


# ------------------------------------------------- the employer's own site

def partner(site, req, ad, rest):
    lang, en = ad["form_lang"], ad["form_lang"] == "en"
    context = base_context(site, ad, req)
    root = site.form_path(ad)
    urls = dict(form_url=root + ("/form" if en else "/skjema"), login_url=root + ("/sign-in" if en else "/logg-inn"))
    context.update(urls, extent=esc(ad["extent"]), teaser=esc(ad["intro"][0]))
    title = ad["title"]
    if rest in ("", "/"):
        body = render("partner_land.html", lang, context)
    elif rest in ("/sign-in", "/logg-inn"):
        if req.method == "POST":
            site.event("login", ok=False, host="partner", user=req.values.get("login_mail", ""))
            context["alert"] = summary(ad, "We don't recognise that e-mail address or password." if en else "Vi kjenner ikke igjen e-postadressen eller passordet.")
        context["action"] = urls["login_url"]
        body = render("partner_login.html", lang, context)
    else:
        values, errors, message = {}, {}, ""
        if req.method == "POST":
            values = req.values
            errors, message, application = try_send(site, ad, fields_of(ad), values, req.files)
            if application:
                return receipt(site, application)
        context.update(action=urls["form_url"], alert=summary(ad, message))
        body = render("partner_form.html", lang, context, state(ad, values, errors))
    cookies = "" if "kk_valg" in req.cookies else render("partner_cookies.html", lang)
    return page(render("partner_base.html", lang, dict(page_title=esc(title), employer=esc(ad["employer"]), content=body, cookies=cookies)))


# ------------------------------------------------------------ login wall

def _portal(lang, title, body, who="", narrow=True):
    return page(render("account_base.html", lang, dict(page_title=esc(title), content=body, who=who, width="narrow" if narrow else "")))


def account(site, req, ad, rest):
    lang, en = ad["form_lang"], ad["form_lang"] == "en"
    user = site.user(req)
    here = site.form_path(ad)
    if not user:
        return go("/konto/logg-inn?" + urllib.parse.urlencode({"neste": here}))
    token = req.values.get("_draft") or f"konto-{user['email']}-{ad['id']}"
    draft = site.drafts.setdefault(token, dict(files=[]))
    names = user["name"].split()
    values, errors, message = dict(fornavn=" ".join(names[:-1]) or user["name"], etternavn=names[-1] if len(names) > 1 else "", epost=user["email"], unntatt="nei"), {}, ""
    if req.method == "POST":
        values = dict(req.values, epost=user["email"])
        for f in req.files:
            draft["files"] = [g for g in draft["files"] if g["field"] != f["field"] or f["field"] == "vitnemal"] + [f]
        errors, message, application = try_send(site, ad, fields_of(ad), values, draft["files"])
        if application:
            site.drafts.pop(token, None)
            return receipt(site, application)
        draft["files"] = [f for f in draft["files"] if f["field"] not in errors]
    context = base_context(site, ad, req)
    kept = [f["filename"] for f in draft["files"] if f["field"] == "cv"]
    context.update(summary=summary(ad, message), cv_kept=f'<div class="info">{"Uploaded" if en else "Lastet opp"}: {esc(kept[-1])}</div>' if kept else "")
    who = f'{esc(user["email"])} <a href="/konto/logg-ut">{"Sign out" if en else "Logg ut"}</a>'
    return _portal(lang, ad["title"], render("account_form.html", lang, context, state(ad, values, errors)), who, narrow=False)


def konto(site, req, what):
    """/konto/...: sign in, new account, code from the e-mail, forgotten password, sign out."""
    target = req.values.get("neste") or req.query.get("neste", "")
    m = re.search(r"/(\d+)$", target)
    ad = site.ad(int(m.group(1))) if m and target.startswith("/") else None
    if not ad:
        return go("/")
    lang, en = ad["form_lang"], ad["form_lang"] == "en"
    flow = FLOWS["account"]
    context = dict(base_context(site, ad, req), next=esc(target), query=esc(urllib.parse.urlencode({"neste": target})))
    values, errors = req.values if req.method == "POST" else {}, {}
    alert = lambda text: f'<div class="alert" role="alert">{esc(text)}</div>'
    form = lambda: FormState((), values, errors, lang, flow["error_html"], flow["error_class"])

    def signed_in(mail):
        token = secrets.token_hex(12)
        site.sessions[token] = mail
        site.event("login", ok=True, host="portal", user=mail)
        return go(target, [("Set-Cookie", f"portal={token}; Path=/; HttpOnly; SameSite=Lax")])

    if what == "logg-inn":
        if req.method == "POST":
            mail = values.get("bruker", "").strip().lower()
            user = site.accounts.get(mail)
            if user and user["verified"] and user["password"] == values.get("passord"):
                return signed_in(mail)
            site.event("login", ok=False, host="portal", user=mail)
            context["alert"] = alert("Wrong e-mail address or password." if en else "Feil e-postadresse eller passord.")
        return _portal(lang, "Sign in" if en else "Logg inn", render("account_login.html", lang, context, form()))
    if what == "ny":
        if req.method == "POST":
            mail = values.get("reg_epost", "").strip().lower()
            need = "This field is required." if en else "Dette feltet må fylles ut."
            for name in ("reg_navn", "reg_epost", "reg_passord", "reg_passord2"):
                if not (values.get(name) or "").strip():
                    errors[name] = need
            if "reg_epost" not in errors and not re.match(r"[^@\s]+@[^@\s]+\.\S+$", mail):
                errors["reg_epost"] = "Not a valid e-mail address." if en else "Ikke en gyldig e-postadresse."
            elif mail in site.accounts and site.accounts[mail]["verified"]:
                errors["reg_epost"] = "There is already an account with this address. Try signing in." if en else "Det finnes allerede en bruker med denne adressen. Prøv å logge inn."
            word = values.get("reg_passord") or ""
            if "reg_passord" not in errors and (len(word) < 10 or word.isdigit() or word.isalpha()):
                errors["reg_passord"] = "The password is too weak." if en else "Passordet er for svakt."
            if "reg_passord2" not in errors and values.get("reg_passord2") != word:
                errors["reg_passord2"] = "The passwords do not match." if en else "Passordene er ikke like."
            if not values.get("reg_vilkar"):
                errors["reg_vilkar"] = "You must accept the terms." if en else "Du må godta vilkårene."
            if not errors:
                code = f"{random.randrange(10 ** 6):06d}"
                site.accounts[mail] = dict(email=mail, name=values["reg_navn"].strip(), password=word, verified=False, code=code)
                site.event("account_created", user=mail)
                site.mails.append(dict(to=mail, subject="Your code" if en else "Koden din", text=(f"Your code is {code}." if en else f"Koden din er {code}."), code=code, time=site.stamp()))
                return go("/konto/kode?" + urllib.parse.urlencode({"neste": target, "bruker": mail}))
            context["alert"] = alert("Please correct the fields below." if en else "Rett opp feltene under.")
        return _portal(lang, "New account" if en else "Ny bruker", render("account_new.html", lang, context, form()))
    if what == "kode":
        mail = (values.get("bruker") or req.query.get("bruker", "")).strip().lower()
        user = site.accounts.get(mail)
        if req.method == "POST":
            if user and values.get("kode", "").strip() == user["code"]:
                user["verified"] = True
                return signed_in(mail)
            context["alert"] = alert("That code is not right." if en else "Koden stemmer ikke.")
        context["mail"] = esc(mail)
        return _portal(lang, "Code" if en else "Kode", render("account_code.html", lang, context, form()))
    if what == "logg-ut":
        site.sessions.pop(req.cookies.get("portal", ""), None)
        return go("/", [("Set-Cookie", "portal=; Path=/; Max-Age=0")])
    text = ("<h1>Forgot your password?</h1><p>Write to support@portal.example and we will help you.</p>" if en
            else "<h1>Glemt passordet?</h1><p>Skriv til hjelp@portal.example, så ordner vi det.</p>")
    return _portal(lang, "Help" if en else "Hjelp", text)


# ---------------------------------------------------- fill in, look over, send

def review(site, req, ad, rest):
    lang, en = ad["form_lang"], ad["form_lang"] == "en"
    fields, root = fields_of(ad), site.form_path(ad)
    first = [f for f in fields if f["rule"].get("page") != 2]
    token = req.values.get("_draft") or req.query.get("d", "")
    draft = site.drafts.get(token)
    context = base_context(site, ad, req)
    if rest == "/2":
        if not draft or not draft.get("checked"):
            return go(root)
        errors, message, values = {}, "", {}
        if req.method == "POST":
            values = req.values
            everything = dict(draft["values"], **values)
            errors, message, application = try_send(site, ad, fields, everything, draft["files"])
            if application:
                site.drafts.pop(token, None)
                return receipt(site, application)
        k, rows = 2 if en else 1, []
        for f in first:
            if f["kind"] == "file":
                shown = ", ".join(g["filename"] for g in draft["files"] if g["field"] == f["name"])
            else:
                shown = draft["values"].get(f["name"], "")
                shown = next((o[k] for o in f["options"] if o[0] == shown), shown)
            rows.append(f'<tr><td>{esc(f["label"][lang])}</td><td>{esc(shown) or "–"}</td></tr>')
        context.update(rows="".join(rows), edit_url=f"{root}?d={token}", confirm_url=root + "/2", draft=token, summary=summary(ad, message))
        return page(render("flow_review_2.html", lang, context, state(ad, values, errors)))
    draft = draft or dict(values={}, files=[])
    values, errors, message = draft["values"], {}, ""
    if req.method == "POST":
        values = clean(req.values)
        files = req.files or draft["files"]
        errors = check(first, values, files, lang, "formal", site.today)
        draft = dict(values=values, files=[f for f in files if f["field"] not in errors], checked=not errors)
        token = site.keep(draft, token)
        if not errors:
            return go(f"{root}/2?d={token}")
        message = say("formal", lang, "summary", n=len(errors)).rstrip(":") + "."
        message = message.replace("..", ".")
    context.update(draft=token, summary=summary(ad, message),
                   cv_kept="".join(f'<div>✓ {esc(f["filename"])} {"(choose another file to replace it)" if en else "(velg en ny fil for å bytte)"}</div>' for f in draft["files"]))
    return page(render("flow_review_1.html", lang, context, state(ad, values, errors)))


# ----------------------------------------------------------- human check

PICTURES = {
    "boat": '<rect width="90" height="90" fill="#bfe3f5"/><rect y="62" width="90" height="28" fill="#2f7fae"/><path d="M{a} 56h44l-9 14h-28z" fill="#7a3b1d"/><path d="M{b} 54V18l20 34z" fill="#fff"/>',
    "house": '<rect width="90" height="90" fill="#d9ecd0"/><rect x="{a}" y="40" width="42" height="36" fill="#b33a3a"/><path d="M{a} 42l21-20 21 20z" fill="#444"/>',
    "tree": '<rect width="90" height="90" fill="#eaf2d7"/><rect x="{b}" y="48" width="8" height="30" fill="#6b4a2b"/><circle cx="{b}" cy="38" r="21" fill="#3f7d3a"/>',
    "car": '<rect width="90" height="90" fill="#e6e6ea"/><path d="M{a} 58h48v-12l-12-2-8-10h-16l-6 12h-6z" fill="#c78a15"/><circle cx="{b}" cy="60" r="7" fill="#222"/><circle cx="60" cy="60" r="7" fill="#222"/>',
    "hill": '<rect width="90" height="90" fill="#cfe0ee"/><path d="M0 80L{b} 24l26 34 14-16 26 38z" fill="#6d7f8f"/>',
}


def humancheck(site, req, ad, rest):
    lang, en = ad["form_lang"], ad["form_lang"] == "en"
    root = site.form_path(ad)
    context = base_context(site, ad, req)
    if rest == "/startet":
        kept = site.human_checks.get(req.body.decode("utf-8", "replace"))
        if kept:
            kept["touched"] = True
            site.event("human_check_touched", job_id=ad["id"])
        return js(dict(ok=True))
    kept = site.human_checks.get(req.values.get("_sjekk", ""))
    if rest == "/send" and req.method == "POST":
        if not kept or not kept["passed"] or kept["job_id"] != ad["id"]:
            return go(root)
        errors, message, application = try_send(site, ad, fields_of(ad), req.values, req.files)
        if application:
            return receipt(site, application)
        context.update(token=req.values["_sjekk"], summary=summary(ad, message))
        return page(render("flow_human_2.html", lang, context, state(ad, req.values, errors)))
    if req.method == "POST" and kept:
        kept["tries"] += 1
        if sorted(req.values.get("valg", "").split(",")) == sorted(map(str, kept["answer"])):
            kept["passed"] = True
            site.event("human_check_passed", job_id=ad["id"])
            context["token"] = req.values["_sjekk"]
            return page(render("flow_human_2.html", lang, context, state(ad)))
        site.event("human_check_failed", job_id=ad["id"])
        context["alert"] = f'<p class="feil" role="alert">{"That was not quite right. Please try again." if en else "Det var ikke helt riktig. Prøv en gang til."}</p>'
    token = secrets.token_hex(10)
    kinds = ["boat"] * random.choice((3, 4))
    kinds += [random.choice([k for k in PICTURES if k != "boat"]) for _ in range(9 - len(kinds))]
    random.shuffle(kinds)
    site.human_checks[token] = dict(job_id=ad["id"], tiles=kinds, answer=[i for i, k in enumerate(kinds) if k == "boat"], passed=False, touched=False, tries=0)
    context.update(token=token, tiles="".join(f'<button type="button" aria-pressed="false" aria-label="{"Picture" if en else "Bilde"} {i + 1}"><img src="/bilde/{token}/{i}.svg" alt=""></button>' for i in range(9)))
    return page(render("flow_human_1.html", lang, context))


def picture(site, token, n):
    kept = site.human_checks.get(token)
    if not kept or n > 8:
        return page("", 404)
    own = random.Random(token + str(n))
    a, b = own.randrange(12, 34), own.randrange(28, 48)
    body = PICTURES[kept["tiles"][n]].format(a=a, b=b)
    return Reply(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 90">{body}</svg>', kind="image/svg+xml")


# ------------------------------------------------------------ dead ends

def closed(site, req, ad, rest):
    context = base_context(site, ad, req)
    context["deadline"] = date_words(ad["deadline_date"], ad["lang"]) if ad["deadline_date"] else ad["deadline_text"]
    return page(render("page_closed.html", ad["form_lang"], context), 410)


def by_email(site, req, ad, rest):
    context = base_context(site, ad, req)
    context["mail"] = esc(ad["contact"][3])
    return page(render("page_email.html", ad["form_lang"], context))


HANDLERS = dict(onepage=onepage, cvfirst=cvfirst, wizard=wizard, modal=by_script("flow_modal.html"), iframe=simple("flow_iframe.html", _viewstate),
                shadow=by_script("flow_shadow.html"), combobox=simple("flow_combobox.html", _lists), phonecode=simple("flow_phonecode.html"),
                screening=simple("flow_screening.html", _questions), dates=simple("flow_dates.html", more=_away), dropzone=dropzone, pastecv=simple("flow_pastecv.html"),
                partner=partner, newtab=simple("flow_newtab.html"), account=account, review=review, locked=by_script("flow_locked.html", _js_texts),
                humancheck=humancheck, stepchat=stepchat, closed=closed, email=by_email)
