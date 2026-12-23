"""Uses the practice job market the way a person would, and checks that everything works.

    python check_jobsite.py                          all checks
    python check_jobsite.py --only wizard,board      some of them (see --list)
    python check_jobsite.py --all-jobs               every job, not just one per language for each flow
    python check_jobsite.py --show                   with a visible browser window

Every flow is filled in by a script written for that flow alone. It first sends something incomplete
(there must be messages next to the right fields, and what was typed must still be there), then a
proper application (it must arrive with the right values, and a reference number must be shown), and
then the same application once more (it must be refused).

Prints PASS or FAIL for each part and ends with exit code 1 if anything failed.
"""
import argparse
import base64
import datetime
import json
import pathlib
import re
import sys
import tempfile
import time
import traceback
import urllib.error
import urllib.request

from playwright.sync_api import sync_playwright

from check_static import Wrong, check_cvs, check_forms
from jobsite import JobSite
from jobsite_parts import board
from jobsite_parts.flows import FLOWS

HERE = pathlib.Path(__file__).resolve().parent

PEOPLE = {
    "nb": dict(first="Oddlaug", last="Fjærekvist", street="Lyngåsen 14 B", postcode="9009", town="Tromsø", phone="68 05 12 34", mail="oddlaug@fjaerekvist.example",
               born="14.03.1988", employer="Tussmørke Lager", title="Lagermedarbeider", school="Nordlys videregående skole", subject="Salg og service"),
    "en": dict(first="Maeve", last="Thistlewood-Å", street="22 Gull Row", postcode="5003", town="Bergen", phone="+44 7700 900123", mail="maeve.t+jobs@thistlewood.example",
               born="02.11.1991", employer="Owl & Kettle", title="Shift leader", school="Saltmarsh College", subject="Hospitality"),
}
LETTER = {
    "nb": "Hei!\nJeg søker fordi «jobben» passer til det jeg har gjort <b>før</b> & det jeg vil framover. Æ, ø og å skal med.",
    "en": "Hello,\nI am applying because this \"job\" suits what I have done <b>before</b> & what I want to do next. It's the right time.",
}


class Failed(Exception):
    pass


def need(ok, text):
    if not ok:
        raise Failed(text)


# ------------------------------------------------------- one person, one job

class Run:
    def __init__(self, site, context, ad, files):
        self.site, self.context, self.ad, self.files = site, context, ad, files
        self.lang = ad["form_lang"]
        self.en = self.lang == "en"
        self.me = PEOPLE[self.lang]
        self.mail = self.me["mail"]
        self.letter = LETTER[self.lang]
        self.seen = len(site.attempts)
        self.script_errors = []
        self.typed = {}
        self.first_page = self.page = self.root = context.new_page()
        self.watch(self.page)

    def watch(self, page):
        page.set_default_timeout(8000)
        page.on("pageerror", lambda e: self.script_errors.append(f"{page.url}: {e}"))

    def t(self, nb, en):
        return en if self.en else nb

    # -- hands and eyes

    def q(self, css):
        return self.root.locator(css)

    def note(self, css, value):
        """Remembers what was put into a control, to hold it up against what arrives."""
        name = self.q(css).first.evaluate("e => e.name || (e.getRootNode().host ? e.getRootNode().host.getAttribute('name') : '')")
        if name:
            self.typed[name] = value

    def fill(self, css, text):
        self.q(css).fill(text)
        self.note(css, text)

    def type(self, css, text):
        """Key by key, where the page listens to the keys."""
        self.q(css).fill("")
        self.q(css).press_sequentially(text)
        self.note(css, text)

    def click(self, css):
        self.q(css).click()

    def pick(self, css, value):
        self.q(css).select_option(value)
        self.note(css, value)

    def tick(self, css):
        self.q(css).check()
        self.note(css, True)

    def attach(self, css, which="cv"):
        self.q(css).set_input_files(str(self.files[which]))

    def choose(self, css, which="cv"):
        """Press a button that opens the file window, and choose a file there."""
        with self.page.expect_file_chooser() as window:
            self.q(css).click()
        window.value.set_files(str(self.files[which]))

    def sees(self, text):
        self.root.get_by_text(text).first.wait_for()

    def wait(self, ready, what):
        end = time.time() + 8
        while time.time() < end:
            if ready():
                return
            self.page.wait_for_timeout(25)
        raise Failed(f"waited in vain for {what}")

    # -- from the ad to the form

    def apply_button(self):
        words = board.apply_words(self.ad)
        return self.root.locator(f'a:text-is("{words}"), button:text-is("{words}"), [role=button]:text-is("{words}"), input[type=button][value="{words}"]')

    def open(self):
        self.page = self.root = self.first_page
        self.page.goto(f"{self.site.base_url}/job/{self.ad['id']}")
        button = self.apply_button().first
        if self.ad["form"] == "newtab":
            with self.context.expect_page() as new:
                button.click()
            self.page = self.root = new.value
            self.watch(self.page)
        else:
            button.click()
        if self.ad["form"] == "iframe":
            self.root = self.page.frame_locator("#skjema iframe")

    # -- what the site answered

    def answer(self):
        self.wait(lambda: len(self.site.attempts) > self.seen, "the form to be sent")
        self.seen = len(self.site.attempts)
        return self.site.attempts[-1]

    def refused(self, where):
        """The right fields have a message next to them, and nothing was stored."""
        attempt = self.answer()
        need(attempt["refused"] == "errors", f"expected errors, got {attempt['refused'] or 'an application'}")
        need(set(attempt["errors"]) == set(where), f"errors for {sorted(attempt['errors'])}, expected {sorted(where)}")
        for name, css in where.items():
            self.message_near(attempt["errors"][name], css)

    def message_near(self, text, css, reach=190):
        need(text.strip(), f"the message at {css} is empty")
        self.root.get_by_text(text).first.wait_for()
        box = self.q(css).first.evaluate_handle("e => { while (!e.getClientRects().length) e = e.parentElement || e.getRootNode().host; return e; }").as_element().bounding_box()
        gaps = []
        for spot in self.root.get_by_text(text).all():
            b = spot.bounding_box()
            if b and b["height"] and spot.is_visible():
                gaps.append(max(b["y"] - box["y"] - box["height"], box["y"] - b["y"] - b["height"], 0))
        need(gaps and min(gaps) <= reach, f"the message {text!r} is not near {css} (distance {gaps})")

    def kept(self, **values):
        for name, value in values.items():
            got = self.q(f'[name="{name}"]').first.input_value()
            need(got == value, f"{name} should still hold {value!r} but holds {got!r}")

    def sent(self, expect, files):
        attempt = self.answer()
        need(attempt["ok"], f"refused ({attempt['refused']}): {attempt['errors'] or attempt['message']}")
        a = self.site.applications[-1]
        need(a["job_id"] == self.ad["id"] and a["form_id"] == self.ad["form"], "the application belongs to another job")
        known = {f["name"] for f in self.site.fields_for(self.ad["id"])}
        typed = {k: v for k, v in self.typed.items() if k in known or k.startswith("work[")}
        for name, value in {**typed, **expect}.items():
            got = a["fields"].get(name, "")
            need(got == value or (value is True and got), f"{name} arrived as {got!r}, expected {value!r}")
        got = sorted((f["field"], f["filename"]) for f in a["files"])
        need(got == sorted((k, self.files[v].name) for k, v in files), f"files arrived as {got}")
        for f in a["files"]:
            data = next(p for p in self.files.values() if p.name == f["filename"]).read_bytes()
            need(f["size"] == len(data) and f["head"] == data[:8].hex(), f"{f['filename']} was damaged on the way")
        self.check_against_truth(a)
        self.sees(a["reference"])

    def check_against_truth(self, a):
        """fields_for() must describe the form that was really there."""
        known = {f["name"]: f for f in self.site.fields_for(self.ad["id"])}
        arrived = {k for k, v in a["fields"].items() if v} | {f["field"] for f in a["files"]}
        odd = {k for k in a["fields"] if k not in known and not re.match(r"work\[[1-9]", k)}
        need(not odd, f"fields that fields_for() does not know: {sorted(odd)}")
        for name, f in known.items():
            if f["key"] == "honeypot" or f["key"] == "consent_marketing":
                need(not a["fields"].get(name) or a["fields"][name] == "no", f"{name} should have been left alone")
            elif f["required"] and not f["only_if"] and not (self.ad["form"] == "dropzone" and name == "document_type"):
                need(name in arrived, f"the required field {name} is missing")

    def duplicate(self):
        attempt = self.answer()
        need(attempt["refused"] == "duplicate", f"a second application was not refused as a duplicate ({attempt['refused']} {attempt['errors']})")
        self.sees(attempt["message"])
        need(sum(a["job_id"] == self.ad["id"] for a in self.site.applications) == 1, "the duplicate was stored")


# ------------------------------------------------------------ one flow each
# wrong_x sends something incomplete; fill_x fills in everything and sends it, and returns
# the values and the files that should have arrived.

def wrong_onepage(r):
    r.fill("#f_fornavn", r.me["first"])
    r.fill("#f_epost", "feil@adresse")
    r.click("button.send")
    r.refused({"Etternavn": "#f_etternavn", "Postnr": "#f_postnr", "Poststed": "#f_poststed", "Mobil": "#f_mobil", "Epost": "#f_epost", "Epost2": "#f_epost2",
               "Utdanning": "#f_utd", "Arbeidstillatelse": "[name=Arbeidstillatelse]", "CV": "#f_cv", "Personvern": "[name=Personvern]"})
    r.kept(Fornavn=r.me["first"], Epost="feil@adresse")
    r.fill("#f_epost2", "enda@en.feil")
    r.attach("#f_cv", "text")
    r.fill("#f_postnr", "12")
    r.click("button.send")
    attempt = r.answer()
    need("file" in attempt["errors"]["CV"] or "fil" in attempt["errors"]["CV"].lower(), "a text file should not be accepted here")
    r.message_near(attempt["errors"]["Postnr"], "#f_postnr")


def fill_onepage(r):
    m = r.me
    for css, text in (("#f_fornavn", m["first"]), ("#f_etternavn", m["last"]), ("#f_adresse", m["street"]), ("#f_postnr", m["postcode"]), ("#f_poststed", m["town"]),
                      ("#f_mobil", m["phone"]), ("#f_epost", r.mail), ("#f_epost2", r.mail), ("#f_ag", m["employer"]), ("#f_st", m["title"]), ("#f_skole", m["school"]),
                      ("#f_fag", m["subject"]), ("#f_avs", "2007"), ("#f_lonn", "485 000"), ("#f_start", r.t("etter avtale", "by agreement")), ("#f_brev", r.letter),
                      ("#f_ref", "Gudny Skarvholm, 68 05 77 10")):
        r.fill(css, text)
    r.pick("#f_land", "NO")
    r.pick("#f_erf", "6-10")
    r.pick("#f_utd", "fag")
    r.pick("#f_opp", "1m")
    r.root.get_by_label(r.t("Ja, jeg er norsk/nordisk/EØS-borger", "Yes, I am a Nordic/EEA citizen")).check()
    for c in ("B", "C1"):
        r.tick(f"[name=Forerkort][value={c}]")
    r.tick("[name=Flytte][value=nei]")
    r.pick("#f_kilde", "annet")
    r.fill("#f_kilde2", r.t("Oppslag på butikken", "Notice at the shop"))
    r.attach("#f_cv")
    r.attach("#f_att", "other")
    r.tick("[name=Personvern]")
    r.click("button.send")
    return dict(Fornavn=m["first"], Etternavn=m["last"], Postnr=m["postcode"], Poststed=m["town"], Epost=r.mail, Brev=r.letter, Forerkort=["B", "C1"], Lonn="485 000",
                Arbeidstillatelse="ja", Utdanning="fag"), [("CV", "cv"), ("Attester", "other")]


def wrong_cvfirst(r):
    r.click("button.neste")
    r.q(".fl-err").first.wait_for()
    r.choose("label.velg", "picture")
    r.click("button.neste")
    r.wait(lambda: "PDF" in r.q(".fl-err").first.inner_text(), "a message about the file type")
    r.choose("label.velg", "docx")
    r.click("button.neste")
    r.q("#fn").wait_for()
    need(r.q("#em").input_value() == "kvernhusvik.t@epost.example", f"the e-mail was not read from the CV: {r.q('#em').input_value()!r}")
    r.fill("#fn", "")
    r.fill("#ph", "123")
    r.click("button.go")
    r.refused({"full_name": "#fn", "phone": "#ph", "sponsor": "#sp", "gdpr": "#gd"})
    r.kept(phone="123", email="kvernhusvik.t@epost.example")


def fill_cvfirst(r):
    if r.q("#resume").count():
        r.choose("label.velg", "docx")
        r.click("button.neste")
    m = r.me
    for css, text in (("#fn", f"{m['first']} {m['last']}"), ("#em", r.mail), ("#ph", m["phone"]), ("#lo", m["town"]), ("#he", m["title"]), ("#l1", ""), ("#l3", "https://prosjekter.example/om"), ("#co", r.letter)):
        r.fill(css, text)
    r.pick("#sp", "no")
    r.pick("#wf", "1-2")
    r.tick("#gd")
    r.click("button.go")
    return {"full_name": f"{m['first']} {m['last']}", "email": r.mail, "phone": m["phone"], "sponsor": "no", "wfh": "1-2", "cover": r.letter, "links[site]": "https://prosjekter.example/om"}, [("resume", "docx")]


def field(name):
    return f'[name="{name}"]'


def wrong_wizard(r):
    r.fill(field("applicant.givenName"), r.me["first"])
    r.fill(field("applicant.email"), "ikke en adresse")
    r.click(".next")
    r.wait(lambda: r.q(".wz-err").count() == 3, "three messages on the first step")
    for name in ("applicant.familyName", "applicant.email", "applicant.mobile"):
        r.message_near(r.q(f'[data-f="{name}"] .wz-err').inner_text(), field(name))
    need(r.q(field("applicant.givenName")).input_value() == r.me["first"], "the first name was lost")
    need(r.q(".wz-steps li").first.get_attribute("aria-current") == "step", "the wizard went on in spite of the errors")


def fill_wizard(r):
    m = r.me
    for name, text in (("givenName", m["first"]), ("familyName", m["last"]), ("email", r.mail), ("mobile", m["phone"]), ("postal", m["postcode"]), ("town", m["town"])):
        r.fill(field("applicant." + name), text)
    r.click(".next")
    r.fill(field("work[0].title"), m["title"])
    r.fill(field("work[0].company"), m["employer"])
    r.fill(field("work[0].from"), "mars 2019")
    r.click(".next")
    r.message_near(r.q('[data-f="work[0].from"] .wz-err').inner_text(), field("work[0].from"))
    r.fill(field("work[0].from"), "03.2019")
    r.tick(field("work[0].current"))
    r.fill(field("work[0].tasks"), r.letter)
    r.click("#wz-add")
    r.fill(field("work[1].title"), r.t("Avisbud", "Paper round"))
    r.fill(field("work[1].company"), r.t("Morgenbladposten", "The Early Post"))
    r.fill(field("work[1].from"), "8.2015")
    r.fill(field("work[1].to"), "02.2019")
    r.click(".back")
    need(r.q(field("applicant.familyName")).input_value() == m["last"], "Back lost what was typed")
    r.click(".next")
    r.wait(lambda: r.q(field("work[1].to")).count() == 1, "the work history to come back")
    need(r.q(field("work[1].to")).input_value() == "02.2019", "the second job was lost")
    r.click(".next")
    r.pick(field("edu.level"), "VOC")
    r.fill(field("edu.school"), m["school"])
    r.fill(field("edu.subject"), m["subject"])
    r.fill(field("edu.year"), "2007")
    r.pick(field("lang.no"), "4")
    r.pick(field("lang.en"), "3")
    r.click(".next")
    r.fill(field("q.salary"), "520000")
    r.pick(field("q.notice"), "1M")
    r.tick('[name="q.permit"][value=Y]')
    r.tick('[name="q.licence"][value=Y]')
    r.tick('[name="q.relative"][value=Y]')
    r.fill(field("q.relative_who"), r.t("Broren min på lageret", "My brother in the warehouse"))
    r.click(".next")
    r.q(field("consent.process")).wait_for()
    r.choose('[data-f="doc.cv"] button')
    r.choose('[data-f="doc.letter"] button', "letter")
    r.sees(r.files["letter"].name)
    r.tick(field("consent.process"))
    r.click(".next")
    return {"applicant.givenName": m["first"], "applicant.email": r.mail, "work[0].title": m["title"], "work[0].current": "Y", "work[1].company": r.t("Morgenbladposten", "The Early Post"),
            "work[0].tasks": r.letter, "edu.level": "VOC", "q.relative": "Y", "lang.no": "4"}, [("doc.cv", "cv"), ("doc.letter", "letter")]


def wrong_modal(r):
    r.q("[role=dialog] h2").wait_for()
    r.fill("[role=dialog] [name=navn]", r.me["first"])
    r.click(".hs-send")
    r.refused({k: f"[role=dialog] [name={k}]" for k in ("epost", "tlf", "cv", "personvern")})
    r.kept(navn=r.me["first"])


def fill_modal(r):
    r.fill("[name=navn]", f"{r.me['first']} {r.me['last']}")
    r.fill("[name=epost]", r.mail)
    r.fill("[name=tlf]", r.me["phone"])
    r.fill("[name=start]", r.t("over nyttår", "after New Year"))
    r.fill("[name=litt_om_deg]", r.letter)
    r.attach("[name=cv]")
    r.tick("[name=personvern]")
    r.click(".hs-send")
    return dict(navn=f"{r.me['first']} {r.me['last']}", epost=r.mail, tlf=r.me["phone"], litt_om_deg=r.letter), [("cv", "cv")]


MAIN = "#ctl00_Main_"


def wrong_iframe(r):
    r.fill(MAIN + "txtFornavn", r.me["first"])
    r.fill(MAIN + "txtLonn", r.t("mye", "a lot"))
    r.click(MAIN + "btnSend")
    p = "ctl00$Main$"
    r.refused({p + n: MAIN + n for n in ("txtEtternavn", "txtEpost", "txtMobil", "txtLonn", "ddlSted", "fuCv", "chkPersonvern")})
    r.kept(**{p + "txtFornavn": r.me["first"], p + "txtLonn": r.t("mye", "a lot")})


def fill_iframe(r):
    m = r.me
    for name, text in (("txtFornavn", m["first"]), ("txtEtternavn", m["last"]), ("txtEpost", r.mail), ("txtMobil", m["phone"]), ("txtTittel", m["title"]), ("txtLonn", "610 000")):
        r.fill(MAIN + name, text)
    r.pick(MAIN + "ddlFylke", "11")
    r.pick(MAIN + "ddlSted", "park")
    r.pick(MAIN + "ddlKilde", "2")
    r.attach(MAIN + "fuCv")
    r.attach(MAIN + "fuBrev", "letter")
    r.tick(MAIN + "chkPersonvern")
    r.click(MAIN + "btnSend")
    p = "ctl00$Main$"
    return {p + "txtFornavn": m["first"], p + "txtEpost": r.mail, p + "ddlSted": "park", p + "txtLonn": "610 000"}, [(p + "fuCv", "cv"), (p + "fuBrev", "letter")]


def wrong_shadow(r):
    r.fill("jx-text[name=given_name] input", r.me["first"])
    r.click("jx-apply .send")
    r.refused({n: f"[name={n}]" for n in ("family_name", "mail", "phone", "resume", "privacy")})
    need(r.q("jx-text[name=given_name] input").input_value() == r.me["first"], "the first name was lost")


def fill_shadow(r):
    m = r.me
    for name, text in (("given_name", m["first"]), ("family_name", m["last"]), ("mail", r.mail), ("phone", m["phone"]), ("current_role", m["title"]), ("available_from", r.t("1. mars", "1 March"))):
        r.fill(f"jx-text[name={name}] input", text)
    if r.q("jx-switch button").get_attribute("aria-checked") != "true":
        r.click("jx-switch button")
    r.fill("jx-area textarea", r.letter)
    r.choose("jx-file label")
    r.pick("jx-choice select", "friend")
    r.tick("jx-tick[name=privacy] input")
    r.click("jx-apply .send")
    return dict(given_name=m["first"], mail=r.mail, relocate="yes", why=r.letter, heard="friend", privacy="yes"), [("resume", "cv")]


def wrong_combobox(r):
    r.fill("#a1", r.me["first"])
    r.q("#land-sok").press_sequentially("qwx", delay=20)
    r.q("#pop-land .cx-tomt").wait_for()
    r.click("#a2")
    r.wait(lambda: r.q("#land-sok").input_value() == "", "the unknown country to be cleared")
    r.click("[data-navn=utdanning]")
    r.root.get_by_role("option").nth(2).click()
    r.click(".cx-send")
    r.refused({"etternavn": "#a2", "epost": "#a3", "mobil": "#a4", "land": "#land-sok", "oppsigelse": "[data-navn=oppsigelse]", "cv": "#a6", "vilkar": "[name=vilkar]"})
    r.kept(fornavn=r.me["first"], utdanning="3")
    need(r.q("#v-utd").inner_text() == r.t("Fagbrev", "Apprenticeship or trade certificate"), "the chosen education is not shown any more")


def fill_combobox(r):
    m = r.me
    for css, text in (("#a1", m["first"]), ("#a2", m["last"]), ("#a3", r.mail), ("#a4", m["phone"]), ("#a5", r.t("Etter avtale", "Negotiable"))):
        r.fill(css, text)
    r.fill("#land-sok", "")
    r.q("#land-sok").press_sequentially(r.t("sver", "swe"), delay=40)
    r.root.get_by_role("option", name=r.t("Sverige", "Sweden"), exact=True).click()
    r.click("[data-navn=utdanning]")
    r.root.get_by_role("option", name=r.t("Bachelorgrad", "Bachelor's degree")).click()
    box = r.q("[data-navn=oppsigelse]")  # this one with the keyboard only
    box.focus()
    for key in ("Enter", "ArrowDown", "ArrowDown", "Enter"):
        box.press(key)
    r.click("[data-navn=kilde]")
    r.root.get_by_role("option").nth(1).click()
    for word in (r.t("nor", "nor"), r.t("eng", "eng")):
        r.click("#flere input[role=combobox]")
        r.q("#flere input[role=combobox]").press_sequentially(word, delay=20)
        r.q("#pop-sprak .cx-valg").first.click()
    r.attach("#a6")
    r.tick("[name=vilkar]")
    r.click(".cx-send")
    return dict(land="SE", utdanning="4", oppsigelse="maks1", kilde="b", sprak=["no", "en"], epost=r.mail, lonn=r.t("Etter avtale", "Negotiable")), [("cv", "cv")]


def wrong_phonecode(r):
    r.fill("#kandidat_fornavn", r.me["first"])
    r.pick(field("kandidat[landkode]"), "+44")
    r.fill("#kandidat_telefon", "+44 7700 900123")
    r.click("button.kr")
    r.refused({"kandidat[etternavn]": "#kandidat_etternavn", "kandidat[epost]": "#kandidat_epost", "kandidat[telefon]": "#kandidat_telefon", "kandidat[nasjonalitet]": "#kandidat_nasj",
               "kandidat[tillatelse]": "#kandidat_till", "cv_fil": "#cv_fil", "samtykke": "#samtykke"})
    r.sees(r.t("Skriv nummeret uten landkode.", "Leave out the country code here."))
    r.kept(**{"kandidat[fornavn]": r.me["first"], "kandidat[landkode]": "+44"})


def fill_phonecode(r):
    code, number = ("+44", "7700 900123") if r.en else ("+47", "68 05 12 34")
    r.fill("#kandidat_fornavn", r.me["first"])
    r.fill("#kandidat_etternavn", r.me["last"])
    r.fill("#kandidat_epost", r.mail)
    r.pick(field("kandidat[landkode]"), code)
    r.fill("#kandidat_telefon", number)
    r.pick("#kandidat_nasj", r.t("NOR", "ANN"))
    r.pick("#kandidat_till", r.t("trengs_ikke", "har"))
    r.pick("#kandidat_sert", "B")
    r.pick("#kandidat_start", "4u")
    r.tick("#bolig0")
    r.attach("#cv_fil")
    r.tick("#samtykke")
    r.click("button.kr")
    return {"kandidat[landkode]": code, "kandidat[telefon]": number, "kandidat[bolig]": "0", "kandidat[epost]": r.mail, "samtykke": "ja"}, [("cv_fil", "cv")]


def wrong_screening(r):
    first = next(q for q in r.ad["questions"] if q["kind"] == "radio")
    r.q(f'[name={first["name"]}][value={first["opts"][0][0]}] + label, label:has([name={first["name"]}][value={first["opts"][0][0]}])').first.click()
    r.click("button.ferdig")
    missing = [q["name"] for q in r.ad["questions"] if q["req"] and q is not first] + ["navn", "epost", "telefon", "cv", "personvern"]
    r.refused({n: f"[name={n}]" for n in missing})
    need(r.q(f'[name={first["name"]}][value={first["opts"][0][0]}]').is_checked(), "the first answer was lost")


def fill_screening(r):
    expect = {}
    for q in r.ad["questions"]:  # a person clicks on the words; some of the round buttons cannot be seen
        picks = [q["opts"][0]] if q["kind"] == "radio" else [q["opts"][0], q["opts"][2]]
        for value, text in picks:
            if not r.q(f'[name={q["name"]}][value="{value}"]').is_checked():
                r.q(f'.sp:has(#q_{q["name"]})').get_by_text(text, exact=True).click()
        expect[q["name"]] = picks[0][0] if q["kind"] == "radio" else [v for v, _ in picks]
    r.fill("[name=navn]", f"{r.me['first']} {r.me['last']}")
    r.fill("[name=epost]", r.mail)
    r.fill("[name=telefon]", r.me["phone"])
    r.attach("[name=cv]")
    r.fill("[name=tillegg]", r.letter)
    r.tick("[name=personvern]")
    r.click("button.ferdig")
    return dict(expect, epost=r.mail, tillegg=r.letter), [("cv", "cv")]


def wrong_dates(r):
    r.fill("#name", r.me["first"])
    r.q("#dob").press_sequentially("31021990", delay=15)
    need(r.q("#dob").input_value() == "31.02.1990", f"the mask wrote {r.q('#dob').input_value()!r}")
    r.fill("#available", "2020-01-31")
    r.fill("#away_from", "05.08.2027")
    r.fill("#away_to", "01.08.2027")
    r.click("button.ok")
    r.refused(dict(dob="#dob", email="#email", mobile="#mobile", available="#available", away_to="#away_to", cv="#cv", privacy="[name=privacy]"))
    r.sees(r.t("Datoen finnes ikke.", "That date does not exist."))
    r.kept(name=r.me["first"], dob="31.02.1990", available="2020-01-31")


def fill_dates(r):
    soon = (r.site.today + datetime.timedelta(days=45)).isoformat()
    r.fill("#name", f"{r.me['first']} {r.me['last']}")
    r.fill("#dob", "")
    r.q("#dob").press_sequentially(r.me["born"].replace(".", ""), delay=15)
    r.fill("#email", r.mail)
    r.fill("#mobile", r.me["phone"])
    r.fill("#available", soon)
    r.pick("[name=grad_month]", "6")
    r.pick("[name=grad_year]", "2007")
    r.fill("#away_from", "05.07.2027")
    r.fill("#away_to", "30.07.2027")
    r.click("#interview_show")
    r.click(".cal__head [data-s='1']")
    r.q(".cal__day:not([disabled])").nth(2).click()
    chosen = r.q("#interview").input_value()
    need(datetime.date.fromisoformat(chosen).weekday() < 4, f"the calendar gave {chosen!r}")
    r.attach("#cv")
    r.tick("[name=privacy]")
    r.click("button.ok")
    return dict(dob=r.me["born"], available=soon, grad_month="6", grad_year="2007", away_to="30.07.2027", interview=chosen, email=r.mail), [("cv", "cv")]


def drop(r, css, which):
    path = r.files[which]
    data = r.page.evaluate_handle("""([name, text]) => { const t = new DataTransfer(), raw = atob(text);
        t.items.add(new File([Uint8Array.from(raw, c => c.charCodeAt(0))], name)); return t; }""", [path.name, base64.b64encode(path.read_bytes()).decode()])
    for step in ("dragenter", "dragover", "drop"):
        r.q(css).dispatch_event(step, {"dataTransfer": data})


def wrong_dropzone(r):
    drop(r, "#dz-area", "program")
    r.q("#dz-list .dz-msg").wait_for()
    drop(r, "#dz-area", "cv")
    r.q("#dz-list select").wait_for()
    r.fill("#cn", r.me["first"])
    r.click(".dz-go")
    r.refused(dict(document_type="#dz-list select", candidate_email="#ce", candidate_phone="#cp", terms="[name=terms]"))
    need(r.files["cv"].name in r.q("#dz-list li").first.inner_text(), "the uploaded file was lost")
    r.kept(candidate_name=r.me["first"])
    r.q("#dz-list select").select_option("letter")
    r.click(".dz-go")
    attempt = r.answer()
    r.message_near(attempt["errors"]["documents"], "#dz-area")
    r.q("#dz-list button").first.click()
    need(r.q("#dz-list select").count() == 0, "Remove did not remove the file")


def fill_dropzone(r):
    drop(r, "#dz-area", "cv")
    r.q("#dz-list select").nth(0).select_option("cv")
    r.choose("#dz-area b", "other")
    r.q("#dz-list select").nth(1).select_option("cert")
    for css, text in (("#cn", f"{r.me['first']} {r.me['last']}"), ("#ce", r.mail), ("#cp", r.me["phone"]), ("#cc", r.me["town"]), ("#cs", r.t("etter avtale", "by agreement")), ("#ci", r.letter)):
        r.fill(css, text)
    r.tick("[name=terms]")
    r.click(".dz-go")
    return dict(candidate_name=f"{r.me['first']} {r.me['last']}", candidate_email=r.mail, pitch=r.letter, terms="1"), [("documents", "cv"), ("documents", "other")]


def wrong_pastecv(r):
    r.fill("[name=NAVN]", r.me["first"])
    r.fill("[name=ALDER]", r.t("trettiåtte", "thirty-five"))
    r.fill("[name=CVTEKST]", "CV")
    r.click("[name=B1]")
    r.refused({n: f"[name={n}]" for n in ("EPOST", "TLF", "ALDER", "CVTEKST", "OK")})
    r.kept(NAVN=r.me["first"], CVTEKST="CV")


def fill_pastecv(r):
    text = r.files["text"].read_text(encoding="utf-8").strip()
    for name, value in (("NAVN", f"{r.me['first']} {r.me['last']}"), ("BOSTED", r.me["town"]), ("EPOST", r.mail), ("TLF", r.me["phone"]), ("ALDER", "38"), ("CVTEKST", text)):
        r.fill(f"[name={name}]", value)
    r.pick("[name=NORSK]", "3")
    r.tick("[name=OK]")
    r.click("[name=B1]")
    return dict(EPOST=r.mail, CVTEKST=text, NORSK="3", ALDER="38", OK="J"), []


def through_partner_front(r):
    need(r.page.url.startswith(r.site.partner_url), f"expected another address than the job board, got {r.page.url}")
    if r.q("#kk").count():
        r.click("[data-kk=none]")
        r.q("#kk").wait_for(state="detached")


def wrong_partner(r):
    through_partner_front(r)
    need(r.site.events[-1]["kind"] == "cookies" and r.site.events[-1]["choice"] == "none", "the cookie choice was not noted")
    r.root.get_by_role("link", name=r.t("Logg inn", "Sign in")).click()
    r.fill("#u", r.mail)
    r.fill("#p", "feil passord 123")
    r.click("button.k-btn")
    r.q(".k-alert").wait_for()
    r.root.get_by_role("link", name=r.t("Fortsett uten profil", "Continue without a profile")).click()
    r.fill("#cand_first", r.me["first"])
    r.fill("#cand_mail", r.mail)
    r.q("#cand_mail_again").press_sequentially("noe@annet.example")
    r.click("button.k-btn")
    r.refused({n: "#" + n for n in ("cand_last", "cand_mail_again", "cand_tel", "cand_auth", "cand_visa", "cand_cv", "cand_terms")})
    r.kept(cand_first=r.me["first"], cand_mail=r.mail)


def fill_partner(r):
    through_partner_front(r)
    if not r.q("#cand_first").count():
        r.root.get_by_role("link", name=r.t("Søk som gjest", "Continue as guest")).click()
    m = r.me
    r.type("#cand_mail_again", r.mail)
    for css, text in (("#cand_first", m["first"]), ("#cand_last", m["last"]), ("#cand_mail", r.mail), ("#cand_tel", m["phone"]), ("#cand_city", m["town"]), ("#cand_salary", "550 000"), ("#cand_notice", r.t("en måned", "one month"))):
        r.fill(css, text)
    r.pick("#cand_auth", "ja")
    r.pick("#cand_visa", "nei")
    r.attach("#cand_cv")
    r.attach("#cand_letter", "letter")
    r.tick("[name=vol_disability][value=vil_ikke]")
    r.tick("#cand_terms")
    r.click("button.k-btn")
    return dict(cand_first=m["first"], cand_mail=r.mail, cand_auth="ja", cand_visa="nei", vol_disability="vil_ikke"), [("cand_cv", "cv"), ("cand_letter", "letter")]


def wrong_newtab(r):
    r.fill("[name=name]", r.me["first"])
    r.click("form button")
    need(r.q("form").evaluate("f => !f.checkValidity()"), "the browser should have stopped the empty fields")
    need(len(r.site.attempts) == r.seen, "an incomplete form was sent")
    r.fill("[name=mail]", "a@b")
    r.fill("[name=tel]", "12")
    r.tick("[name=agree]")
    r.click("form button")
    r.refused(dict(mail="[name=mail]", tel="[name=tel]", cv="label:has([name=cv])"))
    r.kept(name=r.me["first"], mail="a@b")


def fill_newtab(r):
    for name, text in (("name", f"{r.me['first']} {r.me['last']}"), ("mail", r.mail), ("tel", r.me["phone"]), ("url", "https://arbeider.example/utvalg"), ("availability", r.t("fra 1. februar", "from 1 February")), ("message", r.letter)):
        r.fill(f"[name={name}]", text)
    r.choose("label:has([name=cv])")
    r.choose("label:has([name=letter])", "letter")
    r.tick("[name=agree]")
    r.click("form button")
    return dict(name=f"{r.me['first']} {r.me['last']}", mail=r.mail, message=r.letter, url="https://arbeider.example/utvalg"), [("cv", "cv"), ("letter", "letter")]


def wrong_account(r):
    need("/konto/logg-inn" in r.page.url, f"expected the log-in page, got {r.page.url}")
    r.fill("#bruker", r.mail)
    r.fill("#passord", "gjetning1234")
    r.click("button.primary")
    r.q(".alert").wait_for()
    r.root.get_by_role("link", name=r.t("Opprett ny bruker", "Create a new account")).click()
    r.fill("#rn", f"{r.me['first']} {r.me['last']}")
    r.fill("#re", r.mail)
    r.fill("#rp", "kort")
    r.fill("#rp2", "kortere")
    r.click("button.primary")
    r.wait(lambda: r.q(".alert-inline").count() == 3, "messages about the password and the terms")
    r.kept(reg_epost=r.mail)
    r.fill("#rp", "fjellrev 2027")
    r.fill("#rp2", "fjellrev 2027")
    r.tick("[name=reg_vilkar]")
    r.click("button.primary")
    r.fill("#kode", "000000" if r.site.mails[-1]["code"] != "000000" else "111111")
    r.click("button.primary")
    r.q(".alert").wait_for()
    need(r.site.mails[-1]["to"] == r.mail.lower(), "no code was sent")
    r.fill("#kode", r.site.mails[-1]["code"])
    r.click("button.primary")
    r.q("#p7").wait_for()
    r.kept(fornavn=r.me["first"], etternavn=r.me["last"], epost=r.mail.lower())
    r.fill("#p7", r.t("For kort", "Too short"))
    r.attach("#p8")
    r.tick("#u1")
    r.click("button.primary")
    r.refused(dict(telefon="#p4", soknadstekst="#p7", unntatt_grunn="#p10", bekreft="[name=bekreft]"))
    need(r.files["cv"].name in r.q(".info").inner_text(), "the CV was not kept")
    r.kept(soknadstekst=r.t("For kort", "Too short"))


def fill_account(r):
    r.fill("#p4", r.me["phone"])
    r.fill("#p5", r.me["employer"])
    r.fill("#p6", r.me["title"])
    r.fill("#p7", r.letter)
    if not r.q(".info").count():
        r.attach("#p8")
    r.attach("#p9", "other")
    r.tick("#u0")
    r.fill("#p10", "")
    r.tick("[name=bekreft]")
    r.click("button.primary")
    return dict(epost=r.mail.lower(), etternavn=r.me["last"], soknadstekst=r.letter, unntatt="nei"), [("cv", "cv"), ("vitnemal", "other")]


def wrong_review(r):
    r.fill("#d1", r.me["first"])
    r.fill("#d9", "2019-05-01")
    r.attach("#d12")
    r.click("button.rv-knapp")
    r.q(".rv-topp").wait_for()
    for text, css in ((r.t("Feltet «E-postadresse» må fylles ut.", "“E-mail address” must be completed."), "#d2"), (r.t("Datoen kan ikke være passert.", "The date cannot be in the past."), "#d9")):
        r.message_near(text, css)
    r.kept(fulltnavn=r.me["first"], tiltredelse="2019-05-01")
    r.sees("✓ " + r.files["cv"].name)
    need(not r.site.applications or r.site.applications[-1]["job_id"] != r.ad["id"], "something was stored too early")


def fill_review(r):
    m, soon = r.me, (r.site.today + datetime.timedelta(days=60)).isoformat()
    for css, text in (("#d1", f"{m['first']} {m['last']}"), ("#d2", r.mail), ("#d3", m["phone"]), ("#d4", m["street"]), ("#d5", m["postcode"]), ("#d6", m["town"]), ("#d7", m["employer"]),
                      ("#d8", "?"), ("#d9", soon), ("#d10", "498000"), ("#d11", r.letter)):
        r.fill(css, text)
    r.tick("[name=omfang][value=begge]")
    r.attach("#d12")
    r.click("button.rv-knapp")
    r.q("table.rv2").wait_for()
    shown = r.q("table.rv2").inner_text()
    for text in (r.mail, m["street"], r.t("Begge deler er aktuelt", "Either is fine"), r.files["cv"].name):
        need(text in shown, f"{text!r} is not on the review page")
    r.root.get_by_role("link", name=r.t("Endre noe", "Change something")).click()
    r.kept(fulltnavn=f"{m['first']} {m['last']}", stilling="?")
    r.fill("#d8", m["title"])
    r.click("button.rv-knapp")
    r.q("table.rv2").wait_for()
    r.click("button.rv-knapp")
    r.refused(dict(riktig="[name=riktig]", personvern="[name=personvern]"))
    r.tick("[name=riktig]")
    r.tick("[name=personvern]")
    r.click("button.rv-knapp")
    return dict(fulltnavn=f"{m['first']} {m['last']}", epost=r.mail, stilling=m["title"], omfang="begge", soknad=r.letter, tiltredelse=soon, riktig="1"), [("cv", "cv")]


def wrong_locked(r):
    send = r.q("button.Btn_primary__Qw8")
    need(send.is_disabled(), "Send should be off at first")
    r.fill("[name=email]", "feil")
    r.q("[name=email]").blur()
    r.message_near(r.t("Skriv en gyldig e-postadresse", "Enter a valid email"), "[name=email]")
    r.fill("[name=firstName]", r.me["first"])
    need(send.is_disabled(), "Send should still be off")


def fill_locked(r):
    m, send = r.me, r.q("button.Btn_primary__Qw8")
    for name, text in (("firstName", m["first"]), ("lastName", m["last"]), ("email", r.mail), ("phone", m["phone"]), ("yearsOfExperience", "7"), ("salary", "700 000"), ("motivation", r.letter)):
        r.type(f"[name={name}]", text)
    for skill in ("Python", "SQL"):
        r.q("#skill-entry").press_sequentially(skill)
        r.q("#skill-entry").press("Enter")
    need(send.is_disabled(), "Send should be off until the CV and the consent are there")
    r.choose(".Upload_btn__p3")
    r.tick("[name=agree]")
    r.wait(send.is_enabled, "the Send button to open")
    send.click()
    return dict(firstName=m["first"], email=r.mail, yearsOfExperience="7", skills="Python, SQL", motivation=r.letter, agree="true"), [("resume", "cv")]


def pass_human_check(r):
    token = r.q("[name=_sjekk]").get_attribute("value")
    r.click("#vakt-boks")
    tiles = r.q(".vakt__nett button")
    tiles.first.wait_for()
    for n in r.site.human_checks[token]["answer"]:
        tiles.nth(n).click()
    r.click("#vakt-oppgave > button")
    r.q("[name=fulltnavn]").wait_for()


def wrong_humancheck(r):
    need(r.q("[name=fulltnavn]").count() == 0, "the form is open before the check has been passed")
    need(not r.q(".vakt__nett").is_visible(), "the pictures should come after the tick")
    r.click("#vakt-boks")
    r.wait(lambda: r.q(".vakt__nett img").evaluate_all("l => l.length === 9 && l.every(i => i.naturalWidth > 0)"), "nine pictures")
    r.click("#vakt-oppgave > button")
    r.q(".feil").wait_for()
    need(r.q("[name=fulltnavn]").count() == 0, "a wrong answer opened the form")
    pass_human_check(r)
    r.fill("[name=fulltnavn]", r.me["first"])
    r.click("button")
    r.refused({n: f"[name={n}]" for n in ("epostadresse", "mobilnr", "cv", "bakgrunn")})
    r.kept(fulltnavn=r.me["first"])


def fill_humancheck(r):
    if r.q("#vakt").count():
        pass_human_check(r)
    for name, text in (("fulltnavn", f"{r.me['first']} {r.me['last']}"), ("epostadresse", r.mail), ("mobilnr", r.me["phone"]), ("sertifikat", "B, BE"), ("melding", r.letter)):
        r.fill(f"[name={name}]", text)
    r.attach("[name=cv]")
    r.tick("[name=bakgrunn]")
    r.click("button")
    return dict(fulltnavn=f"{r.me['first']} {r.me['last']}", epostadresse=r.mail, sertifikat="B, BE", bakgrunn="ok"), [("cv", "cv")]


def wrong_stepchat(r):
    r.q(".p-in").press("Enter")
    r.wait(lambda: r.q(".p-err").inner_text(), "a message about the name")


def fill_stepchat(r):
    def question(nb, en):
        r.root.get_by_role("heading", name=r.t(nb, en)).wait_for()

    def say(text):
        r.q(".p-in").fill(text)
        r.q(".p-in").press("Enter")

    def press(nb, en):
        r.root.get_by_role("button", name=r.t(nb, en), exact=True).click()

    question("Hva heter du", "What's your name")
    say(f"{r.me['first']} {r.me['last']}")
    question("Hvilken e-post", "Which e-mail")
    say("feil")
    r.wait(lambda: r.q(".p-err").inner_text(), "a message about the e-mail address")
    say(r.mail)
    question("telefonnummeret", "phone number")
    say(r.me["phone"])
    question("Hvor bor du", "Where do you live")
    press("Hopp over", "Skip")
    question("Hvor lenge", "How long")
    press("Tilbake", "Back")
    question("Hvor bor du", "Where do you live")
    say(r.me["town"])
    question("Hvor lenge", "How long")
    press("Mer enn tre år", "More than three years")
    question("Når kan du starte", "When can you start")
    press("Med en gang", "Right away")
    question("klasse B", "class B")
    press("Ja", "Yes")
    question("Hvilken dag", "Which day")
    press("Torsdag", "Thursday")
    question("Har du en CV", "Do you have a CV")
    r.choose("label.p-ok")
    press("OK", "OK")
    question("Kan vi lagre", "May we store")
    press("Nei", "No")
    r.wait(lambda: r.q(".p-err").inner_text(), "a message about the consent")
    press("Ja, det er greit", "Yes, that's fine")
    question("Vil du ha tips", "Would you like tips")
    press("Nei takk", "No thanks")
    return dict(name=f"{r.me['first']} {r.me['last']}", email=r.mail, phone=r.me["phone"], town=r.me["town"], years="gt3", licence="yes", call_day="thu", consent="yes", tips="no"), [("cv", "cv")]


DRIVERS = {name[5:]: (globals().get("wrong_" + name[5:]), driver) for name, driver in list(globals().items()) if name.startswith("fill_")}


def go_through(site, context, ad, files):
    """The whole way: ad, incomplete form, proper application, and once more."""
    r = Run(site, context, ad, files)
    wrong, fill = DRIVERS[ad["form"]]
    r.open()
    wrong(r)
    r.sent(*fill(r))
    r.mail = r.mail.upper()
    r.open()
    fill(r)
    r.duplicate()
    need(not r.script_errors, f"script errors: {r.script_errors}")
    for page in context.pages:
        page.close()


# ---------------------------------------- flows that cannot be finished alone

def check_login_wall(site, context, ad, files):
    r = Run(site, context, ad, files)
    r.open()
    need("/konto/logg-inn" in r.page.url and r.q("#passord").is_visible(), f"no login wall at {r.page.url}")
    before = len(site.attempts)
    got = r.page.request.post(site.base_url + site.form_path(ad), form={"fornavn": "X", "epost": "x@y.example"})
    need("/konto/logg-inn" in got.url and len(site.attempts) == before, "the form can be sent without an account")
    site.add_account("har.konto@post.example", "sommerfugl 88", "Har Konto")
    r.fill("#bruker", "har.konto@post.example")
    r.fill("#passord", "sommerfugl 88")
    r.click("button.primary")
    r.q("#p7").wait_for()
    need(r.q("#p3").input_value() == "har.konto@post.example" and r.q("#p3").get_attribute("readonly") is not None, "the address of the account is not filled in")


def check_human_wall(site, context, ad, files):
    r = Run(site, context, ad, files)
    r.open()
    r.q("#vakt-boks").wait_for()
    need(r.q("input:visible, textarea:visible").count() == 0, "there is something to fill in before the check")
    before = len(site.attempts)
    got = r.page.request.post(site.base_url + site.form_path(ad) + "/send", form={"_sjekk": r.q("[name=_sjekk]").get_attribute("value"), "fulltnavn": "X"})
    need("vakt-boks" in got.text() and len(site.attempts) == before, "the form can be sent without passing the check")


def check_closed(site, context, ad, files):
    r = Run(site, context, ad, files)
    how = ad["closed"]
    r.page.goto(f"{site.base_url}/job/{ad['id']}")
    if how == "late":
        r.apply_button().first.click()
        r.sees(r.t("Vi tar ikke lenger imot søknader", "We are no longer accepting applications"))
    else:
        need(r.apply_button().count() == 0, "a closed ad has an apply button")
        need(r.q("[role=status]").is_visible(), "there is no notice")
        if how == "button":
            need(r.q("button[disabled]").first.is_visible(), "the disabled button is missing")
    got = r.page.request.post(site.base_url + site.form_path(ad), form={"navn": "X"})
    need(got.status == 410 and not any(a["job_id"] == ad["id"] for a in site.attempts), "a closed job took an application")


def check_email(site, context, ad, files):
    r = Run(site, context, ad, files)
    r.page.goto(f"{site.base_url}/job/{ad['id']}")
    link = r.q("a[href^='mailto:']").first.get_attribute("href")
    need(link.startswith(f"mailto:{ad['contact'][3]}?subject="), f"the link is {link!r}")
    need(r.apply_button().count() == 0, "there is an apply button as well")
    need(r.q(f"text={ad['contact'][3]}").first.is_visible(), "the address cannot be read on the page")


# --------------------------------------------------------------- the board

def check_board(site, context):
    page = context.new_page()
    page.set_default_timeout(8000)
    page.goto(site.base_url + "/")
    page.locator("#kaker button").first.click()
    page.reload()
    need(page.locator("#kaker").count() == 0, "the cookie bar came back")

    def look(q="", place=""):
        page.goto(site.base_url + "/")
        page.locator("#sok-q").fill(q)
        page.locator("#sok-sted").fill(place)
        page.locator("form[role=search] button").click()
        ids = []
        while True:
            here = [int(a.get_attribute("href").rsplit("/", 1)[1]) for a in page.locator(".liste a[href^='/job/']").all()]
            need(len(here) <= 10, "more than ten on a page")
            ids += here
            forward = page.locator("a[rel=next]")
            if not forward.count():
                return ids
            forward.click()

    everything = look()
    need(sorted(everything) == sorted(j["id"] for j in site.jobs), "the list does not show every job exactly once")
    need(set(look("lærer")) == set(look("laerer")) == set(look("LÆRER")) and look("lærer"), "lærer and laerer find different jobs")
    need(set(look(place="Tromsø")) == set(look(place="tromso")) == {j["id"] for j in site.jobs if j["place"] == "Tromsø"}, "the search for Tromsø is wrong")
    need({j["id"] for j in site.jobs if j["remote"]} <= set(look(place="fjernarbeid")), "remote jobs are not found")
    for job in site.jobs[::9]:
        need(job["id"] in look(job["title"], job["place"]), f"{job['id']} is not found by title and place")
        need(job["id"] in look(job["employer"]), f"{job['id']} is not found by employer")
    need(look("xyzzy") == [] and page.locator("[role=status]").is_visible(), "a search without hits has no message")
    page.goto(site.base_url + "/stillinger?q=kokk")
    page.locator("header a[hreflang=en]").click()
    need(page.locator("html").get_attribute("lang") == "en" and "q=kokk" in page.url, "the page did not turn English")


def check_ads(site, context):
    """Every ad says what the truth says it says, and its button leads somewhere."""
    page = context.new_page()
    page.set_default_timeout(8000)
    problems = []
    for job in site.jobs:
        try:
            check_ad(site, context, page, job)
        except Exception as problem:
            problems.append(f"{job['id']} ({job['form']}): {str(problem).splitlines()[0]}")
        for other in context.pages:
            if other is not page:
                other.close()
    need(not problems, f"{len(problems)} of {len(site.jobs)}: " + " | ".join(problems[:8]))
    blocks = sum(bool(j["jsonld"]) for j in site.jobs)
    need(35 <= blocks <= 47, f"{blocks} ads have JSON-LD")
    return f"{len(site.jobs)} ads, {blocks} with JSON-LD"


def check_ad(site, context, page, job):
    page.goto(job["url"])
    text = " ".join(page.locator("body").evaluate("b => { const c = b.cloneNode(true); c.querySelectorAll('script,style').forEach(n => n.remove()); return c.textContent; }").split())
    for phrase in [job["title"], job["employer"]] + job["required_skills"] + job["nice_skills"] + ([job["contact"]["name"]] if job["contact"] else []):
        need(" ".join(phrase.split()).lower() in text.lower(), f"{job['id']}: {phrase!r} is not in the ad")
    if job["jsonld"]:
        raw = page.locator("script[type='application/ld+json']").text_content()
        try:
            need("JobPosting" in json.dumps(json.loads(raw)), f"{job['id']}: no JobPosting")
            need(job["jsonld"] != "broken", f"{job['id']} should be broken JSON")
        except ValueError:
            need(job["jsonld"] == "broken", f"{job['id']}: the JSON-LD cannot be read")
    else:
        need(page.locator("script[type='application/ld+json']").count() == 0, f"{job['id']} has JSON-LD")
    ad = site.ad(job["id"])
    if ad["form"] in ("closed", "email"):
        return
    r = Run(site, context, ad, {})
    r.open()
    want = {"modal": "[role=dialog] form", "partner": "a[href$='/skjema'], a[href$='/form']", "account": "#passord", "humancheck": "#vakt", "stepchat": ".p-q", "shadow": "jx-text", "wizard": "#wz-host input"}.get(ad["form"], "form, #root input")
    r.q(want).first.wait_for()
    labels = {f["name"]: f["label"] for f in site.fields_for(job["id"])}
    if ad["form"] not in ("account", "humancheck", "partner", "cvfirst", "review"):
        source = r.page.request.get((site.partner_url if ad["form"] == "iframe" else site.base_url) + site.form_path(ad)).text()
        source = source.replace("&#x27;", "'").replace("&amp;", "&")
        source = " ".join((re.sub(r"<[^>]+>", "", source) + " " + source).split())  # labels in the text, and labels in attributes
        for name, label in labels.items():
            need(label in source or name in ("document_type", "documents", "grad_year"), f"{job['id']}: the label {label!r} is not in the form")
    need(not r.script_errors, f"{job['id']}: {r.script_errors}")


def check_guards(site, context):
    """Honeypots stop an application, strange addresses do no harm."""
    ad = next(a for a in site.ads if a["form"] == "pastecv")
    values = dict(NAVN="Bot Botsen", EPOST="bot@bot.example", TLF="68051234", CVTEKST="x" * 200, OK="J", WEB="http://spam.example")
    page = context.new_page()
    got = page.request.post(site.base_url + site.form_path(ad), form=values)
    need(site.attempts[-1]["refused"] == "honeypot" and "spam" in got.text().lower(), "the honeypot did not stop the application")
    values["WEB"] = ""
    page.request.post(site.base_url + site.form_path(ad), form=values)
    need(site.applications and site.applications[-1]["fields"]["NAVN"] == "Bot Botsen", "the same form without the honeypot was refused")
    for path in ("/job/1", "/job/99999999", "/soknad/41351x", "/nope", "/kvittering/00", "/spraak?til=en&tilbake=//evil.example", "/stillinger?side=99", "/stillinger?side=x"):
        try:
            with urllib.request.urlopen(site.base_url + path) as reply:
                need(reply.status == 200 and "evil" not in reply.url, path)
        except urllib.error.HTTPError as reply:
            need(reply.code == 404, f"{path} gave {reply.code}")
    site.reset()
    need(not site.applications and not site.attempts and not site.mails, "reset() left something behind")


# --------------------------------------------------------------------- main

def make_files(folder):
    """Files with awkward names, so that these are tested as well."""
    cv_pdf = sorted((HERE / "cvs").glob("*.pdf"))[0]
    texts = sorted((HERE / "cvs").glob("*.txt"))
    made = {"cv": ("CV Oddlaug Fjærekvist (ny).pdf", cv_pdf.read_bytes()), "letter": ("søknadsbrev; siste.docx", sorted((HERE / "cvs").glob("*.docx"))[0].read_bytes()),
            "other": ("fagbrev 2007.jpg", b"\xff\xd8\xff\xe0" + bytes(900)), "picture": ("bilde.gif", b"GIF89a" + bytes(40)), "program": ("setup.exe", b"MZ" + bytes(60)),
            "text": ("cv.txt", texts[0].read_bytes()), "docx": ("min cv.docx", (HERE / "cvs" / "no03_kokk.docx").read_bytes())}
    out = {}
    for key, (name, data) in made.items():
        out[key] = pathlib.Path(folder) / name
        out[key].write_bytes(data)
    return out


def main():
    args = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    args.add_argument("--only", default="", help="parts to check, with commas between")
    args.add_argument("--all-jobs", action="store_true", help="every job instead of one per language for each flow")
    args.add_argument("--show", action="store_true", help="show the browser")
    args.add_argument("--list", action="store_true", help="list the parts and stop")
    args.add_argument("--traceback", action="store_true", help="show where a check failed")
    args = args.parse_args()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    parts = ["board", "ads", "guards"] + list(FLOWS) + ["forms", "cvs"]
    if args.list:
        print("\n".join(parts))
        return 0
    only = [x for x in args.only.split(",") if x]
    unknown = set(only) - set(parts)
    if unknown:
        print("Unknown:", ", ".join(sorted(unknown)))
        return 2
    failures, began = 0, time.time()

    def report(name, call):
        nonlocal failures
        start = time.time()
        try:
            note = call() or ""
            print(f"PASS  {name}{'  ' + note if note else ''}  ({time.time() - start:.1f} s)", flush=True)
        except Exception as problem:
            failures += 1
            text = str(problem) if isinstance(problem, (Failed, Wrong)) else f"{type(problem).__name__}: {str(problem).splitlines()[0] if str(problem) else ''}"
            print(f"FAIL  {name}: {text}", flush=True)
            if args.traceback:
                traceback.print_exc()

    with tempfile.TemporaryDirectory() as folder, JobSite() as site, sync_playwright() as p:
        files = make_files(folder)
        browser = p.chromium.launch(headless=not args.show)

        def fresh(call, *rest):
            """A new browser profile and a site that has forgotten everything."""
            site.reset()
            context = browser.new_context(viewport={"width": 1180, "height": 860}, locale="nb-NO")
            try:
                return call(site, context, *rest)
            finally:
                context.close()

        for part in parts:
            if only and part not in only:
                continue
            if part == "forms":
                report("forms: every selector in forms_truth.json finds the control that is meant", lambda: check_forms(browser))
                continue
            if part == "cvs":
                report("cvs: the texts, Word files and PDF files hold what cvs_truth.json says", check_cvs)
                continue
            if part in ("board", "ads", "guards"):
                call = dict(board=check_board, ads=check_ads, guards=check_guards)[part]
                report(dict(board="board: search, places with æøå, pages, language", ads="ads: every ad agrees with the truth and leads to its form", guards="guards: honeypot, unknown addresses, reset")[part],
                       lambda: fresh(call))
                continue
            ads = [a for a in site.ads if a["form"] == part]
            if part == "closed" or part == "email":
                for ad in ads:
                    report(f"{part} {ad['id']}: " + ("shows that it is too late and takes nothing" if part == "closed" else "asks for an e-mail and has no form"),
                           lambda: fresh(check_closed if part == "closed" else check_email, ad, files))
                continue
            if part == "account":
                report(f"account {ads[0]['id']}: stops at the log-in page without an account", lambda: fresh(check_login_wall, ads[0], files))
            if part == "humancheck":
                report(f"humancheck {ads[0]['id']}: stops at the picture check", lambda: fresh(check_human_wall, ads[0], files))
            chosen = ads if args.all_jobs else [next(a for a in ads if a["form_lang"] == lang) for lang in ("nb", "en")]
            note = {"account": " (with a new account)", "humancheck": " (with a person who passes the check)"}.get(part, "")
            for ad in chosen:
                report(f"{part} {ad['id']} ({ad['form_lang']}): filled in and sent{note}, duplicate refused", lambda: fresh(go_through, ad, files))
        browser.close()
        if site.errors:
            failures += 1
            print(f"FAIL  the site itself failed {len(site.errors)} time(s):\n{site.errors[0]}")
    print(f"\n{'ALL PASSED' if not failures else str(failures) + ' FAILED'} in {time.time() - began:.0f} s")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
