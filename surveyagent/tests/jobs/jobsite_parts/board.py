"""The job board: start page, search, result pages and the ads themselves."""
import json
import re
import unicodedata
import urllib.parse

from .render import esc, render

PER_PAGE = 10
MONTHS = {
    "nb": "januar februar mars april mai juni juli august september oktober november desember".split(),
    "en": "January February March April May June July August September October November December".split(),
}
APPLY_WORDS = {
    "nb": ["Søk på stillingen", "Søk her", "Send søknad", "Gå til søknadsskjemaet", "Søk jobben", "Jeg vil søke", "Start søknaden"],
    "nn": ["Søk på stillinga", "Søk her", "Send søknad"],
    "en": ["Apply now", "Apply for this job", "Start your application", "Apply here", "I'm interested", "Go to the application form"],
}


def ui(lang):
    return "en" if lang == "en" else "nb"


def date_words(day, lang, style=0):
    lang = ui(lang)
    if style == 1:
        return f"{day.day:02d}.{day.month:02d}.{day.year}" if lang == "nb" else f"{MONTHS['en'][day.month - 1][:3]} {day.day}, {day.year}"
    return f"{day.day}. {MONTHS['nb'][day.month - 1]} {day.year}" if lang == "nb" else f"{day.day} {MONTHS['en'][day.month - 1]} {day.year}"


# ------------------------------------------------------------------- search

def plain(text):
    """Lower case without accents, so that Tromsø, tromso and tromsoe are the same."""
    text = (text or "").lower()
    for a, b in (("æ", "ae"), ("ø", "o"), ("å", "a"), ("ö", "o"), ("ä", "a"), ("ß", "ss")):
        text = text.replace(a, b)
    text = "".join(c for c in unicodedata.normalize("NFKD", text) if not unicodedata.combining(c))
    for a, b in (("aa", "a"), ("oe", "o"), ("ae", "a")):
        text = text.replace(a, b)
    return " ".join(re.sub(r"[^a-z0-9+#]+", " ", text).split())


def ad_text(ad):
    parts = list(ad["intro"])
    for head, body in ad["sections"]:
        parts.append(head or "")
        parts += body if isinstance(body, list) else [body]
    return "\n".join(parts + list(ad["outro"]))


def index(ad):
    where = [ad["place"], ad["county"] or "", ad.get("place_note", "")]
    if ad["workplace"] == "remote":
        where.append("fjernarbeid remote hjemmekontor home office")
    if ad["workplace"] == "hybrid":
        where.append("delvis hjemmekontor hybrid")
    return dict(title=plain(ad["title"]), employer=plain(ad["employer"]), place=plain(" ".join(where)), text=plain(ad_text(ad)))


def _hit(word, text):
    return f" {word} " in f" {text} " if len(word) <= 2 else word in text


def search(ads, q="", place="", order=""):
    words, places = plain(q).split(), plain(place).split()
    found = []
    for ad in ads:
        ix = ad["index"]
        if not all(_hit(w, ix["place"]) for w in places):
            continue
        score = 0
        for w in words:
            points = 10 * _hit(w, ix["title"]) + 6 * _hit(w, ix["employer"]) + 4 * _hit(w, ix["place"]) + _hit(w, ix["text"])
            if not points:
                break
            score += points
        else:
            found.append((score, ad))
    if order == "frist":
        found.sort(key=lambda x: (x[1]["deadline_date"] is None, x[1]["deadline_date"] or x[1]["published_date"], x[1]["id"]))
    elif order == "nyest" or not words:
        found.sort(key=lambda x: (-x[1]["published_date"].toordinal(), x[1]["id"]))
    else:
        found.sort(key=lambda x: (-x[0], -x[1]["published_date"].toordinal(), x[1]["id"]))
    return [ad for _, ad in found]


# -------------------------------------------------------------- board pages

def shell(req, title, content):
    lang = req.lang
    here = req.path + ("?" + req.raw_query if req.raw_query else "")
    other = "/spraak?" + urllib.parse.urlencode({"til": "nb" if lang == "en" else "en", "tilbake": here})
    return render("board_base.html", lang, dict(
        page_title=esc(title) + " – Jobbnaustet", content=content, other_url=esc(other),
        cookies="" if "jn_kaker" in req.cookies else render("board_cookies.html", lang)))


def search_form(req, q="", place="", order="", sorting=False):
    sort = ""
    if sorting:
        picks = [("treff", "Best treff", "Best match"), ("nyest", "Nyeste først", "Newest first"), ("frist", "Søknadsfrist", "Closing date")]
        sort = ('<div class="liten"><label for="sok-sorter">{{Sorter etter||Sort by}}</label><select id="sok-sorter" name="sorter">'
                + "".join(f'<option value="{v}"{" selected" if v == order else ""}>{{{{{nb}||{en}}}}}</option>' for v, nb, en in picks) + "</select></div>")
        sort = render(sort, req.lang)
    return render("board_search.html", req.lang, dict(q=esc(q), sted=esc(place), sort=sort))


def item(ad, lang, level=2):
    teaser = ad["intro"][0]
    teaser = teaser if len(teaser) < 150 else teaser[:teaser.rfind(" ", 0, 150)] + " …"
    if ad["deadline_date"]:
        when = ("Closing date: " if lang == "en" else "Søknadsfrist: ") + date_words(ad["deadline_date"], lang)
        if ad.get("closed") in ("banner", "button"):
            when = "Closed" if lang == "en" else "Fristen er ute"
    else:
        when = ("Closing date: as soon as possible" if lang == "en" else "Søknadsfrist: snarest")
    return (f'<li><article><h{level}><a href="/job/{ad["id"]}">{esc(ad["title"])}</a></h{level}>'
            f'<p class="meta">{esc(ad["employer"])} · {esc(place_text(ad))}</p>'
            f'<p class="utdrag" lang="{ad["lang"]}">{esc(teaser)}</p><p class="frist">{esc(when)}</p></article></li>')


def home(site, req):
    fields = [("sykepleier", "Helse", None), ("nurse", None, "Nursing"), ("utvikler", "Utvikling", None), ("engineer", None, "Engineering"), ("lager", "Lager", None),
              ("lærer", "Undervisning", None), ("teacher", None, "Teaching"), ("kokk", "Kjøkken", None), ("chef", None, "Kitchen"), ("sjåfør", "Transport", None), ("developer", "IT på engelsk", "IT")]
    chips = "".join(f'<li><a href="/stillinger?q={urllib.parse.quote(q)}">{esc(en if req.lang == "en" else nb)}</a></li>'
                    for q, nb, en in fields if (en if req.lang == "en" else nb))
    latest = "".join(item(ad, req.lang, 3) for ad in search(site.ads, order="nyest")[:6])
    body = render("board_home.html", req.lang, dict(search=search_form(req), fields=chips, latest=latest, count=len(site.ads)))
    return shell(req, "Jobs" if req.lang == "en" else "Ledige jobber", body)


def results(site, req):
    en = req.lang == "en"
    q, place = req.query.get("q", ""), req.query.get("sted", "")
    order = req.query.get("sorter", "") or ("treff" if q else "nyest")
    found = search(site.ads, q, place, order)
    pages = max(1, -(-len(found) // PER_PAGE))
    try:
        page = min(pages, max(1, int(req.query.get("side", "1"))))
    except ValueError:
        page = 1
    part = found[(page - 1) * PER_PAGE:page * PER_PAGE]
    if not found:
        status = "No vacancies match your search." if en else "Ingen stillinger passer til søket."
        listing = ("<p>Try fewer words, another place, or leave one of the fields empty.</p>" if en
                   else "<p>Prøv færre ord, et annet sted, eller la et av feltene stå tomt.</p>")
    else:
        a, b = (page - 1) * PER_PAGE + 1, (page - 1) * PER_PAGE + len(part)
        status = f"Showing {a}–{b} of {len(found)} vacancies" if en else f"Viser {a}–{b} av {len(found)} stillinger"
        rows = [item(ad, req.lang) for ad in part]
        if len(rows) > 4:
            rows.insert(4, '<li class="reklame"><p class="meta">{}</p><p><a href="/tips">{}</a></p></li>'.format(
                *(("From Jobbnaustet", "Five things to check before you send your CV") if en else ("Fra Jobbnaustet", "Fem ting å sjekke før du sender CV-en"))))
        listing = f'<ul class="liste">{"".join(rows)}</ul>'

    def link(n):
        keep = {k: v for k, v in (("q", q), ("sted", place), ("sorter", req.query.get("sorter", "")), ("side", n)) if v}
        return "/stillinger?" + urllib.parse.urlencode(keep)

    nav = ""
    if pages > 1:
        bits = []
        if page > 1:
            bits.append(f'<a rel="prev" href="{esc(link(page - 1))}">{"Previous" if en else "Forrige"}</a>')
        for n in range(1, pages + 1):
            bits.append(f'<span aria-current="page">{n}</span>' if n == page else f'<a href="{esc(link(n))}">{n}</a>')
        if page < pages:
            bits.append(f'<a rel="next" href="{esc(link(page + 1))}">{"Next" if en else "Neste"}</a>')
        nav = f'<nav class="sider" aria-label="{"Pages" if en else "Sider"}">{"".join(bits)}</nav>'
    body = render("board_results.html", req.lang, dict(search=search_form(req, q, place, order, True), status=esc(status), list=listing, pages=nav))
    return shell(req, (q or place or ("Vacancies" if en else "Ledige stillinger")), body)


TEXTS = {
    "/om": (("Om Jobbnaustet", "About Jobbnaustet"),
            ("<p>Jobbnaustet er et øvingssted. Ingen av firmaene, personene eller stillingene finnes.</p><p>Skriv til post@jobbnaustet.example.</p>",
             "<p>Jobbnaustet is a place to practise. None of the companies, people or jobs exist.</p><p>Write to post@jobbnaustet.example.</p>")),
    "/arbeidsgivere": (("For arbeidsgivere", "For employers"),
                       ("<p>Legg ut en stilling fra 0 kroner. Du når 48 000 oppdiktede jobbsøkere.</p>", "<p>Post a vacancy from NOK 0 and reach 48,000 imaginary job seekers.</p>")),
    "/tips": (("Fem ting å sjekke før du sender CV-en", "Five things to check before you send your CV"),
              ("<ol><li>Står telefonnummeret riktig?</li><li>Er datoene i samme format hele veien?</li><li>Heter filen noe annet enn «cv_siste_NY2»?</li><li>Har noen andre lest den?</li><li>Er den kortere enn tre sider?</li></ol>",
               "<ol><li>Is the phone number right?</li><li>Do all dates look the same?</li><li>Is the file called something better than “cv_final_NEW2”?</li><li>Has someone else read it?</li><li>Is it shorter than three pages?</li></ol>")),
    "/personvern": (("Personvernerklæring", "Privacy notice"),
                    ("<p>Vi bruker opplysningene i søknaden til å vurdere deg for stillingen du søker på. De slettes seks måneder etter at stillingen er besatt.</p><p>Du kan når som helst be om innsyn, retting eller sletting. Samtykke til å bli kontaktet om andre stillinger er frivillig og påvirker ikke vurderingen.</p>",
                     "<p>We use the details in your application to assess you for the position you apply for. They are deleted six months after the position has been filled.</p><p>You can ask for access, correction or deletion at any time. Agreeing to be contacted about other vacancies is voluntary and does not affect the assessment.</p>")),
}


def text_page(req, path):
    k = 1 if req.lang == "en" else 0
    head, body = TEXTS[path][0][k], TEXTS[path][1][k]
    return shell(req, head, render("board_text.html", req.lang, dict(heading=esc(head), body=body)))


# ------------------------------------------------------------------- the ads

def place_text(ad):
    return ad.get("place_note") or (ad["place"] if not ad["county"] or ad["county"] == ad["place"] else f'{ad["place"]}, {ad["county"]}')


CONTRACT = {"nb": dict(permanent="Fast stilling", temporary="Midlertidig", seasonal="Sesongarbeid", freelance="Frilansoppdrag", internship="Praksisplass"),
            "nn": dict(permanent="Fast stilling", temporary="Mellombels", seasonal="Sesongarbeid", freelance="Frilansoppdrag", internship="Praksisplass"),
            "en": dict(permanent="Permanent", temporary="Fixed term", seasonal="Seasonal", freelance="Freelance", internship="Internship")}


def deadline_words(ad, style=0):
    if ad["deadline_date"]:
        return date_words(ad["deadline_date"], ad["lang"], style)
    return ad["deadline_text"]


def facts(ad):
    """Key facts, labelled and drawn differently in every layout."""
    en, layout = ad["lang"] == "en", ad["layout"]
    where, kind, extent = place_text(ad), CONTRACT[ad["lang"]][ad["contract"]], ad["extent"]
    if layout == "klassisk":
        names = ("Employer", "Location", "Type of contract", "Working hours", "Closing date") if en else ("Arbeidsgiver", "Arbeidssted", "Ansettelsesform", "Omfang", "Søknadsfrist")
        rows = zip(names, (ad["employer"], where, kind, extent, deadline_words(ad)))
        return "".join(f"<tr><td>{a}</td><td>{esc(b)}</td></tr>" for a, b in rows)
    if layout == "side":
        names = ("Apply by", "Where", "Hours", "Contract") if en else ("Frist", "Hvor", "Stillingsprosent", "Varighet")
        rows = zip(names, (deadline_words(ad, 1), where, extent, kind))
        return "".join(f"<dt>{a}</dt><dd>{esc(b)}</dd>" for a, b in rows)
    if layout == "tekst":
        names = ("Workplace", "Hours", "Apply no later than") if en else ("Sted", "Arbeidstid", "Søk innen")
        return "<br>".join(f"<b>{a}:</b> {esc(b)}" for a, b in zip(names, (where, extent, deadline_words(ad))))
    if layout == "kort":
        last = (("Apply by " if en else "Frist: ") + deadline_words(ad, 1)) if ad["deadline_date"] else deadline_words(ad)
        return "".join(f'<div class="css-ch1p">{esc(x)}</div>' for x in (where, extent, kind, last))
    if layout == "offentlig":
        names = ("Reference no.", "Place of work", "Extent and duration", "Application deadline") if en else ("Stillings-ID", "Arbeidssted", "Omfang og varighet", "Søknadsfrist")
        rows = zip(names, (f'{ad["id"]}/{ad["published_date"].year % 100}', where, f"{extent} ({kind.lower()})", deadline_words(ad, 1)))
        return "".join(f'<tr><th scope="row">{a}</th><td>{esc(b)}</td></tr>' for a, b in rows)
    if layout == "prosa":
        end = deadline_words(ad)
        if en:
            return esc(f"{where}. {extent}. " + (f"Please apply by {end}." if ad["deadline_date"] else f"Start: {end[0].lower() + end[1:]}."))
        return esc(f"{where}. {extent}. " + (f"Vi trenger søknaden din senest {end}." if ad["deadline_date"] else f"Frist: {end[0].lower() + end[1:]}."))
    if layout == "trekk":
        return "".join(f"<span>{esc(x)}</span>" for x in (where, extent, ("Deadline " if en else "Søknadsfrist ") + deadline_words(ad)))
    if layout == "korporat":
        return " &middot; ".join(esc(x) for x in (where, kind, extent, ("Apply before " if en else "Søk før ") + deadline_words(ad)))
    if layout == "faner":
        return esc(f"{where} | {kind} | " + (("Closes " if en else "Siste frist ") + deadline_words(ad, 1)))
    raise KeyError(layout)


def paragraphs(texts):
    return "\n".join(f"<p>{esc(t)}</p>" for t in texts)


def sections(ad):
    layout, out = ad["layout"], []
    for n, (head, body) in enumerate(ad["sections"], 1):
        listed = isinstance(body, list)
        if layout == "klassisk":
            out.append((f"<h2>{esc(head)}</h2>" if head else "") + ("<ul>" + "".join(f"<li>{esc(x)}</li>" for x in body) + "</ul>" if listed else f"<p>{esc(body)}</p>"))
        elif layout == "side":
            out.append(f"<h3>{esc(head)}</h3>" + ("<ul>\n" + "\n".join(f"  <li>{esc(x)}</li>" for x in body) + "\n</ul>" if listed else f"<p>{esc(body)}</p>"))
        elif layout == "tekst":
            out.append(f"<p><strong>{esc(head)}:</strong><br>" + ("<br>".join(("&bull;&nbsp;" if n % 2 else "- ") + esc(x) for x in body) if listed else esc(body)) + "</p>")
        elif layout == "kort":
            rows = "".join(f'<div class="css-r0w"><span>&#10003;</span><div>{esc(x)}</div></div>' for x in body) if listed else f"<div>{esc(body)}</div>"
            out.append(f'<div class="css-k3x9q1"><div class="css-h41z">{esc(head)}</div>{rows}</div>')
        elif layout == "offentlig":
            out.append(f'<tr><th scope="row">{esc(head)}</th><td>' + ("<ul>" + "".join(f"<li>{esc(x)}</li>" for x in body) + "</ul>" if listed else esc(body)) + "</td></tr>")
        elif layout == "prosa":
            out.append((f"<h4>{esc(head)}</h4>" if head else "") + (paragraphs(body) if listed else f"<p>{esc(body)}</p>"))
        elif layout == "trekk":
            inner = "<ul>" + "".join(f"<li>{esc(x)}</li>" for x in body) + "</ul>" if listed else f"<p>{esc(body)}</p>"
            out.append(f'<details{" open" if n == 1 else ""}><summary>{esc(head)}</summary>{inner}</details>')
        elif layout == "korporat":
            inner = "<ul>" + "".join(f"<li><p>{esc(x)}</p></li>" for x in body) + "</ul>" if listed else f"<p>{esc(body)}</p>"
            out.append(f'<section aria-labelledby="s{n}"><h3 id="s{n}">{esc(head)}</h3>{inner}</section>')
    if layout == "faner":
        tabs = "".join(f'<button type="button" role="tab" id="fane{n}" aria-controls="panel{n}" aria-selected="{"true" if n == 1 else "false"}">{esc(h)}</button>'
                       for n, (h, _) in enumerate(ad["sections"], 1))
        panels = "".join(f'<div class="panel" role="tabpanel" id="panel{n}" aria-labelledby="fane{n}"{"" if n == 1 else " hidden"}>'
                         + ("<ul>" + "".join(f"<li>{esc(x)}</li>" for x in b) + "</ul>" if isinstance(b, list) else f"<p>{esc(b)}</p>") + "</div>"
                         for n, (_, b) in enumerate(ad["sections"], 1))
        return f'<div class="tabs" role="tablist">{tabs}</div>{panels}'
    return "\n".join(out)


def contact(ad):
    if not ad["contact"]:
        return ""
    name, role, phone, mail = ad["contact"]
    en, nn = ad["lang"] == "en", ad["lang"] == "nn"
    n = ad["id"] % 3
    who = f"{esc(name)}, {esc(role)}"
    if ad["layout"] in ("offentlig", "side"):
        bits = [f"{esc(name)}<br>{esc(role[0].upper() + role[1:])}"]
        if phone:
            bits.append(("Tel. " if en else "Tlf. ") + esc(phone))
        if mail:
            bits.append(f'<a href="mailto:{esc(mail)}">{esc(mail)}</a>' if ad["form"] != "email" else esc(mail))
        return "<br>".join(bits)
    how = " / ".join(x for x in ((("phone " if en else "tlf. ") + esc(phone)) if phone else "", esc(mail) if mail else "") if x)
    if en:
        lead = ("Questions? Talk to {}", "For more information, contact {}", "Contact: {}")[n]
    elif nn:
        lead = ("Spørsmål? Snakk med {}", "Vil du vite meir? Kontakt {}", "Kontakt: {}")[n]
    else:
        lead = ("Spørsmål om stillingen? Snakk med {}", "Vil du vite mer? Ta kontakt med {}", "Kontaktperson: {}")[n]
    return lead.format(who) + (f", {how}" if how else "") + "."


def apply_words(ad):
    words = APPLY_WORDS[ad["lang"]]
    return words[ad["id"] % len(words)]


def apply_control(ad, url):
    """The button or link that starts the application, as each layout draws it."""
    form, layout, en = ad["form"], ad["layout"], ad["lang"] == "en"
    label, u = esc(apply_words(ad)), esc(url or "")
    css = dict(klassisk="knapp", side="apply", kort="css-8bttn", prosa="go", trekk="pill", korporat="btn-primary").get(layout, "")
    cls = f' class="{css}"' if css else ""
    if form == "closed":
        if ad["closed"] == "banner" or ad["closed"] == "filled":
            return ""
        if ad["closed"] == "button":
            return f'<button{cls} disabled>{"Applications closed" if en else "Stengt for søknader"}</button>'
    if form == "email":
        subject = urllib.parse.quote(("Application: " if en else "Søknad: ") + ad["title"])
        mail = esc(ad["contact"][3])
        words = {"en": "Send your application to", "nn": "Send søknaden til", "nb": "Søknaden sendes til"}[ad["lang"]]
        return f'{words} <a{cls if layout == "klassisk" else ""} href="mailto:{mail}?subject={subject}">{mail}</a>'
    if form == "modal":
        if layout == "tekst":
            return f'<a href="#" data-hurtig="{u}">{label}</a>'
        return f'<button type="button"{cls} data-hurtig="{u}">{label}</button>'
    new = form == "newtab"
    blank = ' target="_blank" rel="noopener"' if new else ""
    if layout == "tekst":
        return ("Ready? " if en else "Klar? ") + f'<a href="{u}"{blank}>{label}</a>'
    if layout == "kort":
        do = f"window.open('{u}','_blank')" if new else f"location.href='{u}'"
        return f'<button type="button"{cls} onclick="{do}">{label}</button>'
    if layout == "offentlig":
        return f'<p><input type="button" class="sokknapp" value="{label}" onclick="location.href=\'{u}\'"></p>'
    if layout == "faner":
        return f'<div class="cta" role="button" tabindex="0" data-href="{u}"{" data-nytt=1" if new else ""}>{label}</div>'
    role = ' role="button"' if layout == "trekk" else ""
    return f'<a{cls}{role} href="{u}"{blank}>{label}</a>'


def notice(ad):
    how, en = ad.get("closed"), ad["lang"] == "en"
    css = dict(klassisk="lukket", side="off", kort="css-n0te", offentlig="utgatt", trekk="stengt", korporat="msg-closed", faner="ferdig").get(ad["layout"], "")
    if how == "banner":
        text = "The deadline for this job has passed." if en else "Søknadsfristen for denne stillingen har gått ut. Det er ikke lenger mulig å søke."
    elif how == "filled":
        text = "This position has been filled and we no longer accept applications." if en else "Stillingen er besatt. Vi tar ikke imot flere søknader."
    elif how == "button":
        text = "We have stopped taking applications for this season." if en else "Vi tar ikke imot flere søknader denne sesongen."
    else:
        return ""
    return f'<p class="{css}" role="status">{text}</p>'


def side_form(ad):
    """Things that also look like forms on real ad pages, and have nothing to do with applying."""
    en = ad["lang"] == "en"
    if ad["layout"] == "side":
        a, b, c = (("Similar jobs by e-mail", "Your e-mail", "Keep me posted") if en else ("Lignende jobber på e-post", "E-posten din", "Varsle meg"))
        return (f'<form action="/varsel" method="post" style="margin-top:36px;border-top:1px solid #dde"><h4>{a}</h4>'
                f'<input type="email" name="varsel_epost" placeholder="{b}" aria-label="{b}"> <button type="submit">{c}</button></form>')
    if ad["layout"] == "klassisk" and ad["id"] % 2:
        a, b, c = (("Know someone who fits? Tip them.", "Friend's e-mail", "Send tip") if en else ("Kjenner du noen som passer? Tips en venn.", "Vennens e-post", "Send tips"))
        return (f'<form action="/tips-en-venn" method="post" style="font-size:14px;margin-top:40px"><label>{a}<br><input type="text" name="venn_epost" placeholder="{b}"></label> '
                f'<button type="submit">{c}</button></form>')
    return ""


def ad_page(site, req, ad):
    lang = ui(ad["lang"])
    url = site.apply_url(ad)
    extra = ""
    if ad["form"] == "iframe":
        t = {"en": "Application form", "nb": "Søknadsskjema"}[lang]
        extra = (f'<section id="skjema"><h2>{t}</h2><iframe src="{esc(site.embed_url(ad))}" title="{t}" width="100%" height="620" style="border:1px solid #ccc;background:#fff"></iframe></section>')
    if ad["form"] == "modal":
        extra = render("modal_opener.html", lang)
    extra += side_form(ad)
    button = apply_control(ad, url)
    return render(f"ad_{ad['layout']}.html", lang, dict(
        ad_lang=ad["lang"], title=esc(ad["title"]), employer=esc(ad["employer"]), place=esc(place_text(ad)), teaser=esc(ad["intro"][0][:150]),
        back="/stillinger", ld=ld_script(site, ad), notice=notice(ad), facts=facts(ad), intro=paragraphs(ad["intro"]), sections=sections(ad),
        outro=paragraphs(ad["outro"]), contact=contact(ad), apply=button, apply2=button, extra=extra))


# ------------------------------------------------------------------ JSON-LD

def html_description(ad):
    out = [f"<p>{esc(t)}</p>" for t in ad["intro"]]
    for head, body in ad["sections"]:
        if head:
            out.append(f"<h3>{esc(head)}</h3>")
        out.append("<ul>" + "".join(f"<li>{esc(x)}</li>" for x in body) + "</ul>" if isinstance(body, list) else f"<p>{esc(body)}</p>")
    return "".join(out + [f"<p>{esc(t)}</p>" for t in ad["outro"]])


def ld_script(site, ad):
    """The schema.org block, with the kinds of sloppiness real ads have (see ad["ld"])."""
    how = ad["ld"]
    if not how:
        return ""
    en = ad["lang"] == "en"
    types = {"full-time": "FULL_TIME", "part-time": "PART_TIME"}[ad["type"]]
    other = dict(temporary="TEMPORARY", seasonal="TEMPORARY", freelance="CONTRACTOR", internship="INTERN").get(ad["contract"])

    def where(town, region):
        address = {"@type": "PostalAddress", "addressLocality": town, "addressCountry": "NO"}
        if region:
            address["addressRegion"] = region
        return {"@type": "Place", "address": address}

    data = {"@context": "https://schema.org/", "@type": "JobPosting", "title": ad["title"], "description": ad_text(ad),
            "identifier": {"@type": "PropertyValue", "name": ad["employer"], "value": str(ad["id"])},
            "datePosted": ad["published_date"].isoformat(), "employmentType": other or types,
            "hiringOrganization": {"@type": "Organization", "name": ad["employer"]}, "jobLocation": where(ad["place"], ad["county"])}
    if ad["deadline_date"]:
        data["validThrough"] = ad["deadline_date"].isoformat() + "T23:59"
    if ad["workplace"] == "remote":
        data.pop("jobLocation")
        data["jobLocationType"] = "TELECOMMUTE"
        data["applicantLocationRequirements"] = {"@type": "Country", "name": "Norway" if en else "Norge"}
    if how == "html":
        data["description"] = html_description(ad)
        data["directApply"] = True
    elif how == "escaped":
        data["description"] = esc(html_description(ad))
        data["hiringOrganization"]["sameAs"] = f"https://www.{re.sub(r'[^a-z]', '', plain(ad['employer']))}.example"
    elif how == "sparse":
        data["description"] = ad["intro"][0]
        data["hiringOrganization"] = ad["employer"]
        data["jobLocation"] = ad["place"]
        for key in ("identifier", "validThrough", "employmentType"):
            data.pop(key, None)
    elif how == "multi":
        data["employmentType"] = [types] + ([other] if other else ["PER_DIEM"])
        towns = re.split(r" (?:or|and|eller|og) ", (ad.get("place_note") or ad["place"]).split(",")[0])
        data["jobLocation"] = [where(t, None) for t in towns]
        data["experienceRequirements"] = {"@type": "OccupationalExperienceRequirements", "monthsOfExperience": str(12 * (ad["years"] or 0))}
        data["skills"] = ", ".join(ad["must"])
    elif how == "graph":
        data.pop("@context")
        data["description"] = html_description(ad)
        data["qualifications"] = "; ".join(ad["must"])
        data = {"@context": "https://schema.org", "@graph": [{"@type": "WebPage", "name": ad["title"], "url": f"{site.base_url}/job/{ad['id']}"},
                                                            {"@type": "Organization", "name": ad["employer"]}, data]}
    elif how == "list":
        data = [{"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [{"@type": "ListItem", "position": 1, "name": "Jobs" if en else "Jobber"}]}, data]
    text = json.dumps(data, ensure_ascii=how in ("escaped", "list"), indent=None if how in ("sparse", "multi") else 2)
    text = text.replace("</", "<\\/")
    if how == "broken":  # a raw line break inside a string and a comma too many: happens on real pages
        text = text.replace("\\n", "\n", 1)
        text = text[:text.rfind("}")] .rstrip() + ",\n}"
    return f'<script type="application/ld+json">{text}</script>'
