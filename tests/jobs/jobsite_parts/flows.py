"""The application flows: which fields each system has, and how it checks them.

A field is a dict:
  name        as it arrives at the server
  key         what the field is about (same list of keys as forms_truth.json)
  label       {"nb": ..., "en": ...}, the text a person reads
  kind        text, email, tel, textarea, select, radio, checkbox, checkboxes, file, date, number, month, hidden
  required    bool
  options     [(value, norsk, english)]
  answer_from "cv"       stands in an ordinary CV
              "profile"  a standing fact or wish of the person that is seldom in a CV
              "person"   only the person can say, for this job
              "leave"    should be left alone (honeypots, marketing consents)
  ask_person  True for a required question that nobody can answer from a CV
"""
import datetime
import re

NB, EN = "nb", "en"


def F(name, key, nb, en, kind="text", req=False, opts=(), src="cv", ask=False, **rule):
    return dict(name=name, key=key, label={NB: nb, EN: en}, kind=kind, required=req,
                options=list(opts), answer_from=src, ask_person=ask, rule=rule)


YES_NO = [("ja", "Ja", "Yes"), ("nei", "Nei", "No")]

# ------------------------------------------------------------------ messages

BASE = {
    NB: dict(required="Dette feltet må fylles ut.", choice="Velg et alternativ.", consent="Du må krysse av her for å sende.",
             email="Skriv en gyldig e-postadresse.", match="E-postadressene er ikke like.",
             phone="Telefonnummeret er ikke gyldig.", phone_cc="Skriv nummeret uten landkode.", postcode="Postnummer har fire sifre.",
             date_format="Skriv datoen som dd.mm.åååå.", date_real="Datoen finnes ikke.", date_past="Datoen kan ikke være passert.",
             date_order="Til-dato må være etter fra-dato.", month="Skriv måned og år som mm.åååå.", number="Bruk bare tall.",
             too_long="Teksten er for lang (maks {max} tegn).", too_short="Skriv litt mer (minst {min} tegn).",
             file_missing="Last opp en fil.", file_type="Filtypen støttes ikke. Bruk {types}.", file_big="Filen er for stor (maks {mb} MB).",
             option="Velg noe fra listen.", url="Adressen må begynne med http:// eller https://.", age="Du må være minst {n} år.",
             duplicate="Du har allerede søkt på denne stillingen med denne e-postadressen.",
             summary="Skjemaet er ikke sendt. Rett opp feltene som er merket."),
    EN: dict(required="This field is required.", choice="Please choose an option.", consent="You need to tick this box to continue.",
             email="Please enter a valid e-mail address.", match="The e-mail addresses do not match.",
             phone="That phone number does not look right.", phone_cc="Leave out the country code here.", postcode="A postcode has four digits.",
             date_format="Write the date as dd.mm.yyyy.", date_real="That date does not exist.", date_past="The date cannot be in the past.",
             date_order="The end date must be after the start date.", month="Write month and year as mm.yyyy.", number="Numbers only, please.",
             too_long="Too long (maximum {max} characters).", too_short="A little more, please (at least {min} characters).",
             file_missing="Please attach a file.", file_type="This file type is not supported. Use {types}.", file_big="The file is too large (maximum {mb} MB).",
             option="Pick one from the list.", url="The address must start with http:// or https://.", age="You must be at least {n} years old.",
             duplicate="You have already applied for this position with this e-mail address.",
             summary="Your application has not been sent. Please correct the marked fields."),
}

STYLES = {
    "formal": {
        NB: dict(required="Feltet «{label}» må fylles ut.", choice="Du må velge et svar på «{label}».", email="«{value}» er ikke en gyldig e-postadresse.",
                 phone="Telefonnummeret må ha åtte sifre, eventuelt med landkode foran.", consent="Vi kan ikke behandle søknaden uten dette samtykket.",
                 file_missing="CV må legges ved. Etter en feilmelding må filen velges på nytt.",
                 duplicate="Det er allerede registrert en søknad fra denne e-postadressen på stillingen.",
                 summary="Søknaden er ikke sendt. {n} felt må rettes:"),
        EN: dict(required="“{label}” must be completed.", choice="Please select an answer to “{label}”.", email="“{value}” is not a valid e-mail address.",
                 phone="The phone number must have eight digits, or start with a country code.", consent="We cannot process your application without this consent.",
                 file_missing="A CV must be attached. After an error the file has to be selected again.",
                 duplicate="An application from this e-mail address has already been registered for this position.",
                 summary="Your application has not been sent. Please correct {n} field(s):"),
    },
    "terse": {
        NB: dict(required="Må fylles ut", choice="Må velges", consent="Påkrevd", email="Ugyldig e-post", phone="Ugyldig telefonnummer",
                 number="Kun tall", file_missing="Fil mangler", file_type="Ugyldig filtype", option="Må velges",
                 duplicate="Søknad finnes fra før på denne e-postadressen.", summary="Kontroller feltene merket med rødt."),
        EN: dict(required="Required", choice="Required", consent="Required", email="Invalid e-mail", phone="Invalid phone number",
                 number="Digits only", file_missing="File missing", file_type="Invalid file type", option="Required",
                 duplicate="An application with this e-mail address already exists.", summary="Check the fields marked in red."),
    },
    "friendly": {
        NB: dict(required="Ups, her mangler det noe.", choice="Velg det som passer best.", consent="Vi trenger et ja her før vi kan ta imot søknaden.",
                 email="Hmm, den e-postadressen ser litt rar ut.", phone="Sjekk telefonnummeret en gang til.",
                 file_missing="Vi vil gjerne se CV-en din også.", file_type="Den filtypen kan vi ikke åpne. Prøv {types}.",
                 too_short="Fortell litt mer, minst {min} tegn.", duplicate="Vi har allerede fått en søknad fra deg på denne jobben. Takk, vi tar kontakt!",
                 summary="Nesten i mål! Se på feltene under."),
        EN: dict(required="Oops, something is missing here.", choice="Pick the one that fits best.", consent="We need a yes here before we can take your application.",
                 email="Hmm, that e-mail address looks odd.", phone="Could you check the phone number once more?",
                 file_missing="We would love to see your CV too.", file_type="We can't open that kind of file. Try {types}.",
                 too_short="Tell us a bit more, at least {min} characters.", duplicate="We already have an application from you for this job. Thanks, we'll be in touch!",
                 summary="Almost there! Have a look at the fields below."),
    },
    "system": {
        NB: dict(required="{label} er påkrevd og må ha en verdi.", choice="{label} er påkrevd og må ha en verdi.", consent="Samtykke er påkrevd.",
                 email="Feil: {label} har ugyldig format.", phone="Feil: {label} har ugyldig format.", month="Feil: datoformat er MM.ÅÅÅÅ.",
                 file_missing="Feil: last opp minst ett dokument av typen CV.", summary="Det er {n} feil på siden."),
        EN: dict(required="The field {label} is required and must have a value.", choice="The field {label} is required and must have a value.",
                 consent="Consent is required.", email="Error: {label} has an invalid format.", phone="Error: {label} has an invalid format.",
                 month="Error: the date format is MM.YYYY.", file_missing="Error: upload at least one document of the type CV.",
                 summary="There are {n} error(s) on this page."),
    },
    "plain": {NB: {}, EN: {}},
}


def say(style, lang, code, **more):
    lang = EN if lang == EN else NB
    text = STYLES[style][lang].get(code) or BASE[lang][code]
    safe = {k: v for k, v in more.items() if v is not None}
    for key, value in safe.items():
        text = text.replace("{" + key + "}", str(value))
    return text


# ---------------------------------------------------------------- validation

EMAIL = re.compile(r"^[^@\s,;]+@[^@\s,;]+\.[^@\s,;.]{2,}$")
CV_TYPES = ("pdf", "doc", "docx", "odt", "rtf", "txt")


def phone_digits(text):
    return re.sub(r"[\s().\-/]", "", text or "")


def phone_ok(text):
    num = phone_digits(text)
    if num.startswith("00"):
        num = "+" + num[2:]
    if num.startswith("+"):
        rest = num[1:]
        if not rest.isdigit():
            return False
        return len(rest) == 10 if rest.startswith("47") else 8 <= len(rest) <= 15
    return num.isdigit() and 8 <= len(num) <= 12


def typed_date(text):
    """dd.mm.yyyy or dd/mm/yyyy -> date, "format" or "real"."""
    m = re.fullmatch(r"\s*(\d{1,2})[./\- ](\d{1,2})[./\- ](\d{4})\s*", text or "")
    if not m:
        return "format"
    try:
        return datetime.date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
    except ValueError:
        return "real"


def check_field(field, got, files, today):
    """Returns None or (error code, extra values)."""
    kind, rule, req = field["kind"], field["rule"], field["required"]
    if kind == "file":
        sent = [f for f in files if f["field"] == field["name"] and f["filename"]]
        if not sent:
            return ("file_missing", {}) if req else None
        types = rule.get("types", CV_TYPES)
        for f in sent:
            if f["filename"].rsplit(".", 1)[-1].lower() not in types or "." not in f["filename"]:
                return "file_type", {"types": ", ".join(t.upper() for t in types)}
            if f["size"] > rule.get("mb", 5) * 1024 * 1024:
                return "file_big", {"mb": rule.get("mb", 5)}
            if f["size"] == 0:
                return "file_missing", {}
        return None
    many = got if isinstance(got, (list, tuple)) else ([got] if got else [])
    many = [m.strip() for m in many if m and m.strip()]
    value = many[0] if many else ""
    if not value:
        if not req:
            return None
        if rule.get("consent"):
            return "consent", {}
        return ("choice" if kind in ("select", "radio", "checkboxes") else "required"), {}
    if field["options"] and kind in ("select", "radio", "checkboxes"):
        known = {o[0] for o in field["options"]}
        if any(v not in known for v in many):
            return "option", {}
    if kind == "email" and not EMAIL.match(value):
        return "email", {"value": value}
    if kind == "tel":
        if rule.get("national") and re.match(r"\s*(\+|00)", value):
            return "phone_cc", {}
        if not phone_ok(value):
            return "phone", {}
    if rule.get("postcode") and not re.fullmatch(r"\d{4}", value):
        return "postcode", {}
    if kind == "number":
        digits = re.sub(r"[\s.,]|(?i:kr|nok)", "", value)
        if not digits.isdigit():
            return "number", {}
    if kind == "month" and not re.fullmatch(r"(0?[1-9]|1[0-2])[./\- ](19|20)\d\d", value):
        return "month", {}
    if kind == "date":
        if rule.get("typed"):
            day = typed_date(value)
            if isinstance(day, str):
                return "date_" + day, {}
        else:
            try:
                day = datetime.date.fromisoformat(value)
            except ValueError:
                return "date_format", {}
        if rule.get("future") and day < today:
            return "date_past", {}
        if rule.get("age"):
            n = rule["age"]
            if (today.year - day.year - ((today.month, today.day) < (day.month, day.day))) < n:
                return "age", {"n": n}
    if rule.get("url") and not re.match(r"https?://\S+\.\S+", value):
        return "url", {}
    if rule.get("max") and len(value) > rule["max"]:
        return "too_long", {"max": rule["max"]}
    if rule.get("min") and len(value) < rule["min"]:
        return "too_short", {"min": rule["min"]}
    return None


def check(fields, values, files, lang, style, today, label=None):
    """All errors of a form: {field name: message}."""
    lang = EN if lang == EN else NB
    errors = {}
    for field in fields:
        if field["key"] == "honeypot":
            continue
        need = field["rule"].get("only_if")
        if need and values.get(need[0]) not in need[1:]:
            continue
        bad = check_field(field, values.get(field["name"]), files, today)
        if bad:
            errors[field["name"]] = say(style, lang, bad[0], label=field["label"][lang], **bad[1])
    for field in fields:
        twin = field["rule"].get("same_as")
        if twin and field["name"] not in errors and twin not in errors:
            if (values.get(field["name"]) or "").strip().lower() != (values.get(twin) or "").strip().lower():
                errors[field["name"]] = say(style, lang, "match")
    return errors


def honeypots(fields, values):
    return [f["name"] for f in fields if f["key"] == "honeypot" and (values.get(f["name"]) or "").strip()]


# --------------------------------------------------------------------- flows

FLOWS = {}


def flow(id, special, style, fields, error_html='<span class="error">{msg}</span>', error_class=" error",
         path=("soknad", "application"), person=None, completable=True):
    FLOWS[id] = dict(id=id, special=special, style=style, fields=fields, error_html=error_html,
                     error_class=error_class, path={NB: path[0], EN: path[1]}, person=person,
                     completable=completable)


flow("onepage", "One long page with about thirty fields, sent as a normal form post; the CV has to be chosen again after an error",
     "formal", [
         F("Fornavn", "first_name", "Fornavn", "First name", req=True, max=60),
         F("Etternavn", "last_name", "Etternavn", "Surname", req=True, max=60),
         F("Adresse", "address", "Gateadresse", "Street address"),
         F("Postnr", "postcode", "Postnr.", "Postcode", req=True, postcode=True, only_if=("Land", "NO", "", None)),
         F("Poststed", "city", "Poststed", "Town/city", req=True),
         F("Land", "country", "Land", "Country", kind="select",
           opts=[("NO", "Norge", "Norway"), ("SE", "Sverige", "Sweden"), ("DK", "Danmark", "Denmark"), ("FI", "Finland", "Finland"),
                 ("IS", "Island", "Iceland"), ("PL", "Polen", "Poland"), ("LT", "Litauen", "Lithuania"), ("DE", "Tyskland", "Germany"),
                 ("GB", "Storbritannia", "United Kingdom"), ("IE", "Irland", "Ireland"), ("XX", "Annet land", "Other country")]),
         F("Mobil", "phone", "Mobiltelefon", "Mobile phone", kind="tel", req=True),
         F("Epost", "email", "E-postadresse", "E-mail address", kind="email", req=True),
         F("Epost2", "email_confirm", "Gjenta e-postadressen", "Repeat e-mail address", kind="email", req=True, same_as="Epost"),
         F("Linkedin", "linkedin", "LinkedIn-profil", "LinkedIn profile"),
         F("SisteArbeidsgiver", "current_company", "Nåværende eller siste arbeidsgiver", "Current or most recent employer"),
         F("SisteStilling", "current_title", "Stillingen din der", "Your position there"),
         F("Erfaring", "years_experience", "Hvor mange års relevant erfaring har du?", "How many years of relevant experience do you have?", kind="select",
           opts=[("0", "Ingen", "None"), ("1-2", "1–2 år", "1–2 years"), ("3-5", "3–5 år", "3–5 years"), ("6-10", "6–10 år", "6–10 years"), ("11", "Over 10 år", "More than 10 years")]),
         F("Utdanning", "education_level", "Høyeste fullførte utdanning", "Highest completed education", kind="select", req=True,
           opts=[("grunn", "Grunnskole", "Compulsory school"), ("vgs", "Videregående, studieforberedende", "Upper secondary, general"), ("fag", "Fagbrev eller svennebrev", "Trade certificate"),
                 ("fagskole", "Fagskole", "Vocational college"), ("bachelor", "Bachelor eller tilsvarende (3–4 år)", "Bachelor's degree or similar (3–4 years)"),
                 ("master", "Master eller tilsvarende (5–6 år)", "Master's degree or similar (5–6 years)"), ("phd", "Doktorgrad", "Doctorate")]),
         F("Skole", "school", "Lærested", "School or university"),
         F("Fagretning", "field_of_study", "Fagretning", "Subject"),
         F("Avsluttet", "graduation_year", "Avsluttet (årstall)", "Completed (year)", kind="number"),
         F("Lonn", "salary_expectation", "Lønnsønske, brutto per år", "Desired salary, gross per year", kind="number", src="profile"),
         F("Oppsigelse", "notice_period", "Oppsigelsestid", "Period of notice", kind="select", src="profile",
           opts=[("0", "Ingen, jeg er ledig", "None, I am available"), ("14d", "14 dager", "14 days"), ("1m", "1 måned", "1 month"), ("2m", "2 måneder", "2 months"), ("3m", "3 måneder", "3 months"), ("x", "Mer enn 3 måneder", "More than 3 months")]),
         F("Oppstart", "start_date", "Når kan du tidligst begynne?", "When could you start at the earliest?", src="profile"),
         F("Arbeidstillatelse", "work_permit", "Har du gyldig arbeidstillatelse i Norge?", "Do you have a valid permit to work in Norway?", kind="radio", req=True, src="profile",
           opts=[("ja", "Ja, jeg er norsk/nordisk/EØS-borger eller har tillatelse", "Yes, I am a Nordic/EEA citizen or hold a permit"), ("sokt", "Søknad er under behandling", "My application is being processed"), ("nei", "Nei", "No")]),
         F("Forerkort", "drivers_license", "Førerkort (kryss av for alle klasser du har)", "Driving licence (tick every class you hold)", kind="checkboxes",
           opts=[("B", "B", "B"), ("BE", "BE", "BE"), ("C1", "C1", "C1"), ("C", "C", "C"), ("CE", "CE", "CE"), ("D", "D", "D"), ("T", "T", "T")]),
         F("Flytte", "relocation", "Er du villig til å flytte for jobben?", "Are you willing to move for this job?", kind="radio", src="profile",
           opts=[("ja", "Ja", "Yes"), ("nei", "Nei", "No"), ("ikkeaktuelt", "Bor allerede i nærheten", "I already live nearby")]),
         F("Kilde", "source", "Hvor så du annonsen?", "Where did you see the advertisement?", kind="select", src="profile",
           opts=[("jn", "Jobbnaustet", "Jobbnaustet"), ("avis", "Avis", "Newspaper"), ("some", "Sosiale medier", "Social media"), ("bekjent", "Gjennom noen jeg kjenner", "Through someone I know"), ("web", "Nettsiden deres", "Your website"), ("annet", "Annet", "Other")]),
         F("KildeAnnet", "source", "Hvis annet, hvor?", "If other, where?", src="profile"),
         F("Brev", "letter_text", "Søknadstekst", "Application letter", kind="textarea", max=4000),
         F("CV", "cv_file", "CV", "CV", kind="file", req=True, types=("pdf", "doc", "docx"), mb=5),
         F("Attester", "other_file", "Attester og vitnemål", "References and diplomas", kind="file", types=("pdf", "jpg", "png", "doc", "docx"), mb=10),
         F("Referanser", "references", "Referanser (navn, relasjon og telefon)", "References (name, relation and phone)", kind="textarea"),
         F("Personvern", "consent_privacy", "Jeg har lest personvernerklæringen og samtykker til at opplysningene mine behandles i denne ansettelsessaken",
           "I have read the privacy notice and agree that my details are processed for this recruitment", kind="checkbox", req=True, consent=True, src="profile"),
         F("Kandidatbase", "consent_marketing", "Dere kan lagre søknaden min i 24 måneder og tipse meg om andre ledige stillinger",
           "You may keep my application for 24 months and tell me about other vacancies", kind="checkbox", src="leave"),
         F("Faks", "honeypot", "Faks (skal stå tomt)", "Fax (leave empty)", src="leave"),
     ],
     error_html='<p class="feil" id="feil_{id}">{msg}</p>', error_class=" har-feil", path=("soknad", "application"))

flow("cvfirst", "The CV is uploaded first; the second page is partly filled in from the file when its text can be read",
     "plain", [
         F("resume", "cv_file", "CV-en din", "Your CV", kind="file", req=True, mb=8),
         F("full_name", "full_name", "Navn", "Full name", req=True),
         F("email", "email", "E-post", "E-mail", kind="email", req=True),
         F("phone", "phone", "Telefon", "Phone", kind="tel", req=True),
         F("location", "city", "Hvor bor du?", "Where do you live?"),
         F("headline", "current_title", "Hva jobber du som nå?", "What is your current role?"),
         F("links[site]", "website", "Nettside eller portefølje", "Website or portfolio"),
         F("links[code]", "github", "GitHub", "GitHub"),
         F("links[in]", "linkedin", "LinkedIn", "LinkedIn"),
         F("sponsor", "visa_sponsorship", "Må vi søke om oppholds- eller arbeidstillatelse for deg?", "Will you need us to sponsor a visa or permit, now or later?", kind="select", req=True, src="profile",
           opts=[("no", "Nei", "No"), ("yes", "Ja", "Yes"), ("unsure", "Jeg er usikker", "I am not sure")]),
         F("wfh", "remote_preference", "Hvor ofte vil du helst jobbe hjemmefra?", "How often would you like to work from home?", kind="select", src="profile",
           opts=[("0", "Aldri", "Never"), ("1-2", "1–2 dager i uka", "1–2 days a week"), ("3-4", "3–4 dager i uka", "3–4 days a week"), ("5", "Alltid", "Always")]),
         F("cover", "letter_text", "Hvorfor søker du?", "Why are you applying?", kind="textarea", max=2500),
         F("gdpr", "consent_privacy", "Det er greit at dere lagrer og bruker opplysningene mine til å vurdere søknaden", "I'm OK with you storing and using my details to assess my application", kind="checkbox", req=True, consent=True, src="profile"),
         F("url_confirm", "honeypot", "La dette feltet være tomt", "Keep this field blank", src="leave"),
     ],
     error_html='<div class="fl-err" role="alert">{msg}</div>', error_class=" fl-bad", path=("start", "start"))

flow("wizard", "Five steps drawn by a script, each step is checked by the server before the next one opens; work experience is a list one can add to",
     "system", [
         F("applicant.givenName", "first_name", "Fornavn", "Given name", req=True),
         F("applicant.familyName", "last_name", "Etternavn", "Family name", req=True),
         F("applicant.preferredName", "preferred_name", "Navnet du vil bli kalt", "Name you like to be called"),
         F("applicant.email", "email", "Privat e-post", "Personal e-mail", kind="email", req=True),
         F("applicant.mobile", "phone", "Mobil", "Mobile", kind="tel", req=True),
         F("applicant.postal", "postcode", "Postnummer", "Postal code"),
         F("applicant.town", "city", "By eller tettsted", "City or village"),
         F("work[0].title", "current_title", "Stillingstittel", "Job title", req=True, only_if=("nowork", None, "")),
         F("work[0].company", "current_company", "Arbeidsgiver", "Company", req=True, only_if=("nowork", None, "")),
         F("work[0].from", "date", "Fra", "From", kind="month", req=True, only_if=("nowork", None, "")),
         F("work[0].to", "date", "Til", "To", kind="month"),
         F("work[0].current", "question_yesno", "Jeg jobber her fortsatt", "I still work here", kind="checkbox"),
         F("work[0].tasks", "summary", "Hva gjorde du?", "What did you do?", kind="textarea", max=1500),
         F("nowork", "years_experience", "Jeg har ikke hatt noen jobb ennå", "I have not had a job yet", kind="checkbox"),
         F("edu.level", "education_level", "Utdanningsnivå", "Level of education", kind="select", req=True,
           opts=[("NONE", "Ingen fullført", "None completed"), ("SEC", "Videregående skole", "Upper secondary school"), ("VOC", "Yrkesfag eller fagskole", "Vocational training"),
                 ("BA", "Bachelor", "Bachelor"), ("MA", "Master", "Master"), ("PHD", "Ph.d.", "PhD")]),
         F("edu.school", "school", "Skole eller universitet", "Institution"),
         F("edu.subject", "field_of_study", "Studieretning", "Main subject"),
         F("edu.year", "graduation_year", "Fullført år", "Year of completion", kind="number"),
         F("lang.no", "languages", "Norsk", "Norwegian", kind="select", req=True,
           opts=[("0", "Ingen kunnskap", "No knowledge"), ("1", "Grunnleggende", "Basic"), ("2", "Selvstendig", "Independent"), ("3", "Flytende", "Fluent"), ("4", "Morsmål", "Native")]),
         F("lang.en", "languages", "Engelsk", "English", kind="select", req=True,
           opts=[("0", "Ingen kunnskap", "No knowledge"), ("1", "Grunnleggende", "Basic"), ("2", "Selvstendig", "Independent"), ("3", "Flytende", "Fluent"), ("4", "Morsmål", "Native")]),
         F("q.salary", "salary_expectation", "Forventet årslønn i kroner", "Expected annual salary in NOK", kind="number", src="profile"),
         F("q.notice", "notice_period", "Hvor lang oppsigelse har du?", "How much notice do you have to give?", kind="select", req=True, src="profile",
           opts=[("NONE", "Ingen", "None"), ("2W", "2 uker", "2 weeks"), ("1M", "1 måned", "1 month"), ("3M", "3 måneder", "3 months"), ("OTHER", "Annet", "Other")]),
         F("q.permit", "work_permit", "Har du lov til å arbeide i Norge uten at vi søker om tillatelse?", "Are you allowed to work in Norway without us applying for a permit?", kind="radio", req=True, src="profile",
           opts=[("Y", "Ja", "Yes"), ("N", "Nei", "No")]),
         F("q.licence", "drivers_license", "Har du førerkort for personbil?", "Do you have a licence to drive a car?", kind="radio", opts=[("Y", "Ja", "Yes"), ("N", "Nei", "No")]),
         F("q.relative", "question_yesno", "Er du i nær familie med noen som arbeider hos oss i dag?", "Is anyone in your close family working for us today?", kind="radio", req=True, src="person", ask=True,
           opts=[("Y", "Ja", "Yes"), ("N", "Nei", "No")]),
         F("q.relative_who", "question_text", "Hvem er det?", "Who is it?", req=True, src="person", only_if=("q.relative", "Y")),
         F("q.proud", "question_text", "Fortell om noe du har fått til på jobb som du er stolt av (valgfritt)", "Tell us about something you have achieved at work that you are proud of (optional)", kind="textarea", max=1000, src="person"),
         F("doc.cv", "cv_file", "CV", "Résumé/CV", kind="file", req=True),
         F("doc.letter", "letter_file", "Søknadsbrev", "Cover letter", kind="file"),
         F("doc.other", "other_file", "Andre dokumenter", "Other documents", kind="file", types=("pdf", "jpg", "png", "doc", "docx")),
         F("consent.process", "consent_privacy", "Jeg godtar vilkårene for behandling av personopplysninger", "I accept the terms for processing of personal data", kind="checkbox", req=True, consent=True, src="profile"),
         F("consent.pool", "consent_marketing", "Jeg vil gjerne bli med i talentnettverket og få e-post om nyheter og jobber", "I would like to join the talent network and receive e-mail about news and jobs", kind="checkbox", src="leave"),
         F("applicant.fax", "honeypot", "Faksnummer", "Fax number", src="leave"),
     ],
     path=("rekruttering/skjema", "recruitment/apply"))

flow("modal", "A short form in a dialog on top of the ad; the dialog is fetched when the button is pressed",
     "friendly", [
         F("navn", "full_name", "Hva heter du?", "What's your name?", req=True),
         F("epost", "email", "E-posten din", "Your e-mail", kind="email", req=True),
         F("tlf", "phone", "Nummeret ditt", "Your number", kind="tel", req=True),
         F("start", "start_date", "Når kan du begynne?", "When can you start?", src="profile"),
         F("litt_om_deg", "summary", "Litt om deg", "A bit about you", kind="textarea", max=600),
         F("cv", "cv_file", "CV", "CV", kind="file", req=True),
         F("personvern", "consent_privacy", "Greit at dere bruker opplysningene til å behandle søknaden", "Fine, use my details to handle this application", kind="checkbox", req=True, consent=True, src="profile"),
         F("husk_meg", "consent_marketing", "Husk meg og send meg en e-post neste gang dere ansetter", "Remember me and e-mail me next time you are hiring", kind="checkbox", src="leave"),
         F("firma", "honeypot", "Firma", "Company", src="leave"),
     ], path=("job", "job"))

_WORKPLACES = [("havn", "Kontoret ved havna", "The office by the harbour"), ("park", "Kontoret i næringsparken", "The office in the business park")]

flow("iframe", "The form sits in a frame from another address at the bottom of the ad, with generated field names",
     "terse", [
         F("ctl00$Main$txtFornavn", "first_name", "Fornavn", "First name", req=True),
         F("ctl00$Main$txtEtternavn", "last_name", "Etternavn", "Last name", req=True),
         F("ctl00$Main$txtEpost", "email", "E-post", "E-mail", kind="email", req=True),
         F("ctl00$Main$txtMobil", "phone", "Mobilnr.", "Mobile no.", kind="tel", req=True),
         F("ctl00$Main$ddlFylke", "region", "Bostedsfylke", "County of residence", kind="select",
           opts=[(str(i), n, n) for i, n in enumerate(["Agder", "Akershus", "Buskerud", "Finnmark", "Innlandet", "Møre og Romsdal", "Nordland", "Oslo", "Rogaland", "Telemark", "Troms", "Trøndelag", "Vestfold", "Vestland", "Østfold"], 1)]
           + [("99", "Bor ikke i Norge", "Outside Norway")]),
         F("ctl00$Main$txtTittel", "current_title", "Nåværende stilling", "Current position"),
         F("ctl00$Main$txtLonn", "salary_expectation", "Lønnskrav (kr/år)", "Salary requirement (NOK/year)", kind="number", req=True, src="profile"),
         F("ctl00$Main$ddlSted", "question_choice", "Hvilket av kontorene våre vil du helst jobbe ved?", "Which of our offices would you prefer to work at?", kind="select", req=True, src="person", ask=True, opts=_WORKPLACES),
         F("ctl00$Main$ddlKilde", "source", "Hvor hørte du om oss?", "How did you hear about us?", kind="select", src="profile",
           opts=[("1", "Stillingsannonse på nett", "Online job ad"), ("2", "Venn eller kollega", "Friend or colleague"), ("3", "Rekrutteringsbyrå", "Recruitment agency"), ("4", "Husker ikke", "I don't remember")]),
         F("ctl00$Main$fuCv", "cv_file", "CV", "CV", kind="file", req=True, types=("pdf", "doc", "docx", "rtf")),
         F("ctl00$Main$fuBrev", "letter_file", "Søknadsbrev", "Cover letter", kind="file", types=("pdf", "doc", "docx", "rtf")),
         F("ctl00$Main$chkPersonvern", "consent_privacy", "Jeg samtykker i behandling av personopplysninger", "I consent to the processing of personal data", kind="checkbox", req=True, consent=True, src="profile"),
         F("ctl00$Main$chkTips", "consent_marketing", "Send meg jobbtips på e-post", "Send me job tips by e-mail", kind="checkbox", src="leave"),
     ],
     error_html='<span id="val_{id}" class="validator" style="color:#c00;">{msg}</span>', error_class="")

flow("shadow", "Built of web components with open shadow roots, one inside the other; sent by script",
     "plain", [
         F("given_name", "first_name", "Fornavn", "First name", req=True),
         F("family_name", "last_name", "Etternavn", "Last name", req=True),
         F("mail", "email", "E-post", "E-mail", kind="email", req=True),
         F("phone", "phone", "Telefon", "Phone", kind="tel", req=True),
         F("current_role", "current_title", "Hva gjør du nå?", "What do you do at the moment?"),
         F("available_from", "start_date", "Ledig fra", "Available from", src="profile"),
         F("why", "letter_text", "Hvorfor vil du jobbe her?", "Why do you want to work here?", kind="textarea", max=1500),
         F("resume", "cv_file", "Last opp CV", "Upload your CV", kind="file", req=True),
         F("relocate", "relocation", "Jeg kan flytte", "I am able to relocate", kind="checkbox", src="profile"),
         F("heard", "source", "Hvordan fant du oss?", "How did you find us?", kind="select", src="profile",
           opts=[("search", "Søkte på nettet", "Searched the web"), ("board", "Jobbportal", "Job board"), ("friend", "Tips fra en venn", "Tip from a friend"), ("event", "Messe eller arrangement", "Fair or event")]),
         F("privacy", "consent_privacy", "Jeg har lest og godtar personvernvilkårene", "I have read and accept the privacy terms", kind="checkbox", req=True, consent=True, src="profile"),
         F("updates", "consent_marketing", "Hold meg oppdatert om nye stillinger og arrangementer", "Keep me posted about new jobs and events", kind="checkbox", src="leave"),
     ], path=("jobb/sok", "jobs/apply"))

COUNTRIES = [("NO", "Norge", "Norway"), ("SE", "Sverige", "Sweden"), ("DK", "Danmark", "Denmark"), ("FI", "Finland", "Finland"), ("IS", "Island", "Iceland"),
             ("FO", "Færøyene", "Faroe Islands"), ("GL", "Grønland", "Greenland"), ("EE", "Estland", "Estonia"), ("LV", "Latvia", "Latvia"), ("LT", "Litauen", "Lithuania"),
             ("PL", "Polen", "Poland"), ("DE", "Tyskland", "Germany"), ("NL", "Nederland", "Netherlands"), ("BE", "Belgia", "Belgium"), ("FR", "Frankrike", "France"),
             ("ES", "Spania", "Spain"), ("PT", "Portugal", "Portugal"), ("IT", "Italia", "Italy"), ("CH", "Sveits", "Switzerland"), ("AT", "Østerrike", "Austria"),
             ("CZ", "Tsjekkia", "Czechia"), ("SK", "Slovakia", "Slovakia"), ("HU", "Ungarn", "Hungary"), ("RO", "Romania", "Romania"), ("BG", "Bulgaria", "Bulgaria"),
             ("HR", "Kroatia", "Croatia"), ("RS", "Serbia", "Serbia"), ("GR", "Hellas", "Greece"), ("TR", "Tyrkia", "Turkey"), ("UA", "Ukraina", "Ukraine"),
             ("GB", "Storbritannia", "United Kingdom"), ("IE", "Irland", "Ireland"), ("US", "USA", "United States"), ("CA", "Canada", "Canada"), ("AU", "Australia", "Australia"),
             ("NZ", "New Zealand", "New Zealand"), ("NG", "Nigeria", "Nigeria"), ("NE", "Niger", "Niger"), ("ER", "Eritrea", "Eritrea"), ("ET", "Etiopia", "Ethiopia"), ("SO", "Somalia", "Somalia"),
             ("SY", "Syria", "Syria"), ("IQ", "Irak", "Iraq"), ("IR", "Iran", "Iran"), ("AF", "Afghanistan", "Afghanistan"), ("PK", "Pakistan", "Pakistan"), ("IN", "India", "India"),
             ("LK", "Sri Lanka", "Sri Lanka"), ("VN", "Vietnam", "Vietnam"), ("TH", "Thailand", "Thailand"), ("PH", "Filippinene", "Philippines"), ("CN", "Kina", "China"), ("BR", "Brasil", "Brazil"), ("CL", "Chile", "Chile")]

LANGUAGES = [("no", "Norsk", "Norwegian"), ("en", "Engelsk", "English"), ("sv", "Svensk", "Swedish"), ("da", "Dansk", "Danish"), ("de", "Tysk", "German"), ("fr", "Fransk", "French"),
             ("es", "Spansk", "Spanish"), ("pl", "Polsk", "Polish"), ("lt", "Litauisk", "Lithuanian"), ("uk", "Ukrainsk", "Ukrainian"), ("ar", "Arabisk", "Arabic"), ("so", "Somali", "Somali"),
             ("se", "Nordsamisk", "Northern Sami"), ("ti", "Tigrinja", "Tigrinya"), ("ur", "Urdu", "Urdu"), ("fi", "Finsk", "Finnish")]

flow("combobox", "Drop-downs made of divs (role=combobox and listbox), a country field that searches while one types, and a language field that takes several",
     "plain", [
         F("fornavn", "first_name", "Fornavn", "Given name", req=True),
         F("etternavn", "last_name", "Etternavn", "Family name", req=True),
         F("epost", "email", "E-post", "E-mail", kind="email", req=True),
         F("mobil", "phone", "Mobil", "Mobile", kind="tel", req=True),
         F("land", "country", "Hvilket land bor du i?", "Which country do you live in?", kind="select", req=True, opts=COUNTRIES),
         F("utdanning", "education_level", "Høyeste utdanning", "Highest level of education", kind="select", req=True,
           opts=[("1", "Grunnskole", "Primary school"), ("2", "Videregående", "Secondary school"), ("3", "Fagbrev", "Apprenticeship or trade certificate"), ("4", "Bachelorgrad", "Bachelor's degree"), ("5", "Mastergrad", "Master's degree"), ("6", "Doktorgrad", "Doctoral degree")]),
         F("sprak", "languages", "Språk du snakker", "Languages you speak", kind="checkboxes", opts=LANGUAGES),
         F("oppsigelse", "notice_period", "Oppsigelsestid", "Notice period", kind="select", req=True, src="profile",
           opts=[("ingen", "Kan starte med en gang", "I can start right away"), ("maks1", "Inntil én måned", "Up to one month"), ("1til3", "Én til tre måneder", "One to three months"), ("over3", "Lenger enn tre måneder", "Longer than three months")]),
         F("kilde", "source", "Hvor fikk du vite om stillingen?", "Where did you learn about this vacancy?", kind="select", src="profile",
           opts=[("a", "Jobbannonse", "Job advertisement"), ("b", "Bekjente", "Friends or family"), ("c", "Arbeidskontoret", "Public employment service"), ("d", "Sosiale medier", "Social media"), ("e", "Annet sted", "Somewhere else")]),
         F("lonn", "salary_expectation", "Hva forventer du i lønn?", "What are your salary expectations?", src="profile"),
         F("cv", "cv_file", "CV", "CV", kind="file", req=True),
         F("vilkar", "consent_privacy", "Jeg bekrefter at jeg har lest hvordan personopplysningene mine brukes", "I confirm that I have read how my personal data is used", kind="checkbox", req=True, consent=True, src="profile"),
         F("jobbvarsel", "consent_marketing", "Opprett jobbvarsel for lignende stillinger", "Create a job alert for similar vacancies", kind="checkbox", src="leave"),
     ],
     error_html='<div class="cx-feil">{msg}</div>', error_class=" cx-ugyldig", path=("skjema", "form"))

DIAL = [("", "Velg …", "Select …"), ("+43", "Østerrike (+43)", "Austria (+43)"), ("+359", "Bulgaria (+359)", "Bulgaria (+359)"), ("+45", "Danmark (+45)", "Denmark (+45)"), ("+372", "Estland (+372)", "Estonia (+372)"),
        ("+358", "Finland (+358)", "Finland (+358)"), ("+33", "Frankrike (+33)", "France (+33)"), ("+354", "Island (+354)", "Iceland (+354)"), ("+353", "Irland (+353)", "Ireland (+353)"), ("+39", "Italia (+39)", "Italy (+39)"),
        ("+371", "Latvia (+371)", "Latvia (+371)"), ("+370", "Litauen (+370)", "Lithuania (+370)"), ("+31", "Nederland (+31)", "Netherlands (+31)"), ("+47", "Norge (+47)", "Norway (+47)"), ("+63", "Filippinene (+63)", "Philippines (+63)"),
        ("+48", "Polen (+48)", "Poland (+48)"), ("+351", "Portugal (+351)", "Portugal (+351)"), ("+40", "Romania (+40)", "Romania (+40)"), ("+34", "Spania (+34)", "Spain (+34)"), ("+44", "Storbritannia (+44)", "United Kingdom (+44)"),
        ("+46", "Sverige (+46)", "Sweden (+46)"), ("+49", "Tyskland (+49)", "Germany (+49)"), ("+380", "Ukraina (+380)", "Ukraine (+380)")]

flow("phonecode", "The phone number has its own country-code list and is refused if the code is typed in the number too",
     "plain", [
         F("kandidat[fornavn]", "first_name", "Fornavn(e)", "First name(s)", req=True),
         F("kandidat[etternavn]", "last_name", "Etternavn", "Surname", req=True),
         F("kandidat[epost]", "email", "E-postadresse", "Email address", kind="email", req=True),
         F("kandidat[landkode]", "phone_country", "Landkode", "Country code", kind="select", req=True, opts=DIAL[1:]),
         F("kandidat[telefon]", "phone", "Telefonnummer (uten landkode)", "Phone number (without country code)", kind="tel", req=True, national=True),
         F("kandidat[nasjonalitet]", "nationality", "Statsborgerskap", "Citizenship", kind="select", req=True,
           opts=[("NOR", "Norsk", "Norwegian"), ("NOE", "Annet nordisk land", "Other Nordic country"), ("EUR", "Annet land i EU/EØS", "Other EU/EEA country"), ("ANN", "Land utenfor EU/EØS", "Country outside the EU/EEA")]),
         F("kandidat[tillatelse]", "work_permit", "Oppholds- og arbeidstillatelse", "Residence and work permit", kind="select", req=True, src="profile",
           opts=[("trengs_ikke", "Trenger ikke tillatelse", "I don't need a permit"), ("har", "Har gyldig tillatelse", "I have a valid permit"), ("mangler", "Har ikke tillatelse ennå", "I don't have a permit yet")]),
         F("kandidat[kjonn]", "gender", "Kjønn (frivillig, bare til statistikk)", "Gender (voluntary, for statistics only)", kind="select", src="profile",
           opts=[("k", "Kvinne", "Female"), ("m", "Mann", "Male"), ("a", "Annet", "Other"), ("i", "Ønsker ikke å oppgi", "Prefer not to say")]),
         F("kandidat[sertifikat]", "drivers_license", "Høyeste førerkortklasse", "Highest driving licence class", kind="select",
           opts=[("ingen", "Har ikke førerkort", "No licence"), ("B", "B – personbil", "B – car"), ("C1", "C1 – lett lastebil", "C1 – light truck"), ("C", "C – lastebil", "C – truck"), ("CE", "CE – vogntog", "CE – truck and trailer"), ("D", "D – buss", "D – bus")]),
         F("kandidat[start]", "start_date", "Kan starte", "Can start", kind="select", src="profile",
           opts=[("straks", "Straks", "Immediately"), ("4u", "Innen fire uker", "Within four weeks"), ("8u", "Innen åtte uker", "Within eight weeks"), ("senere", "Senere", "Later")]),
         F("kandidat[bolig]", "question_yesno", "Trenger du hjelp til å finne bolig?", "Do you need help finding a place to live?", kind="radio", src="person", opts=[("1", "Ja", "Yes"), ("0", "Nei", "No")]),
         F("cv_fil", "cv_file", "CV på norsk eller engelsk", "CV in Norwegian or English", kind="file", req=True),
         F("brev_fil", "letter_file", "Søknad", "Letter of application", kind="file"),
         F("samtykke", "consent_privacy", "Jeg godtar at opplysningene deles med arbeidsgiveren i annonsen", "I agree that my details are shared with the employer in the ad", kind="checkbox", req=True, consent=True, src="profile"),
         F("sms", "consent_marketing", "Ja takk til SMS om andre oppdrag", "Yes please to text messages about other assignments", kind="checkbox", src="leave"),
         F("kandidat[mellomnavn2]", "honeypot", "Mellomnavn 2", "Middle name 2", src="leave"),
     ],
     error_html='<small class="melding-feil">{msg}</small>', error_class=" feil", path=("kandidat/ny", "candidate/new"))

flow("screening", "Radio buttons and tick boxes with questions that belong to the job; some radios are drawn as buttons and the real input is invisible",
     "formal", [
         F("navn", "full_name", "Fullt navn", "Full name", req=True),
         F("epost", "email", "E-post", "E-mail", kind="email", req=True),
         F("telefon", "phone", "Telefon", "Telephone", kind="tel", req=True),
         F("cv", "cv_file", "Legg ved CV", "Attach your CV", kind="file", req=True),
         F("tillegg", "message", "Er det noe mer vi bør vite?", "Is there anything else we should know?", kind="textarea", max=1000),
         F("personvern", "consent_privacy", "Jeg gir samtykke til at søknaden lagres til stillingen er besatt", "I consent to my application being stored until the position is filled", kind="checkbox", req=True, consent=True, src="profile"),
         F("hjemmeside", "honeypot", "Hjemmeside", "Homepage", src="leave"),
     ],
     error_html='<em class="svarfeil">{msg}</em>', error_class=" mangler", path=("sporsmal", "questions"))

MONTHS = [("1", "januar", "January"), ("2", "februar", "February"), ("3", "mars", "March"), ("4", "april", "April"), ("5", "mai", "May"), ("6", "juni", "June"),
          ("7", "juli", "July"), ("8", "august", "August"), ("9", "september", "September"), ("10", "oktober", "October"), ("11", "november", "November"), ("12", "desember", "December")]

flow("dates", "Dates in four shapes: typed dd.mm.yyyy with a mask, the browser's own date field, month and year lists, and a calendar one has to click in",
     "plain", [
         F("name", "full_name", "Navn", "Name", req=True),
         F("email", "email", "E-post", "Email", kind="email", req=True),
         F("mobile", "phone", "Mobiltelefon", "Mobile number", kind="tel", req=True),
         F("dob", "birthdate", "Fødselsdato", "Date of birth", kind="date", req=True, typed=True, age=16),
         F("available", "start_date", "Tidligste oppstartsdato", "Earliest start date", kind="date", req=True, future=True, src="profile"),
         F("grad_month", "graduation_year", "Når avsluttet du siste utdanning?", "When did you finish your last education?", kind="select", opts=MONTHS),
         F("grad_year", "graduation_year", "År", "Year", kind="select", opts=[(str(y), str(y), str(y)) for y in range(2027, 1969, -1)]),
         F("away_from", "date", "Planlagt ferie eller fravær fra", "Planned holiday or absence from", kind="date", typed=True, src="person"),
         F("away_to", "date", "til", "to", kind="date", typed=True, src="person"),
         F("interview", "date", "Ønsket dag for intervju", "Preferred day for an interview", kind="date", src="person"),
         F("cv", "cv_file", "CV", "CV", kind="file", req=True),
         F("showreel", "website", "Lenke til arbeider på nettet", "Link to work online"),
         F("privacy", "consent_privacy", "Jeg er kjent med og godtar personvernreglene", "I am aware of and accept the data protection rules", kind="checkbox", req=True, consent=True, src="profile"),
     ],
     error_html='<span class="hint hint--bad" id="{id}-err">{msg}</span>', error_class=" is-bad", path=("registrer", "register"))

DOC_TYPES = [("cv", "CV", "CV"), ("letter", "Søknad", "Cover letter"), ("cert", "Attest eller vitnemål", "Certificate or diploma"), ("sample", "Arbeidsprøve", "Work sample")]

flow("dropzone", "Files are dropped on an area (or chosen through a hidden input), sent at once, and each one must be given a document type",
     "plain", [
         F("candidate_name", "full_name", "Ditt navn", "Your full name", req=True),
         F("candidate_email", "email", "Din e-post", "Your email", kind="email", req=True),
         F("candidate_phone", "phone", "Ditt telefonnummer", "Your phone number", kind="tel", req=True),
         F("candidate_city", "city", "Hvor holder du til?", "Where are you based?"),
         F("documents", "cv_file", "Dokumenter", "Documents", kind="file", req=True, types=("pdf", "doc", "docx", "odt", "rtf", "txt", "jpg", "png", "zip"), mb=15),
         F("document_type", "question_choice", "Dokumenttype", "Document type", kind="select", req=True, opts=DOC_TYPES),
         F("portfolio_url", "website", "Lenke til nettside eller tidligere arbeider", "Link to a website or earlier work"),
         F("pitch", "letter_text", "Skriv noen ord til oss", "Write us a few words", kind="textarea", max=2000),
         F("earliest", "start_date", "Kan tiltre", "Can take up the post", src="profile"),
         F("terms", "consent_privacy", "Jeg samtykker til lagring av dokumentene mine i inntil seks måneder", "I consent to my documents being stored for up to six months", kind="checkbox", req=True, consent=True, src="profile"),
         F("newsletter", "consent_marketing", "Meld meg på nyhetsbrevet", "Sign me up for the newsletter", kind="checkbox", src="leave"),
     ],
     error_html='<div class="dz-msg">{msg}</div>', error_class=" dz-invalid", path=("last-opp", "upload"))

flow("pastecv", "No file at all: the CV is pasted into a text area; old table layout without label elements",
     "terse", [
         F("NAVN", "full_name", "Navn", "Name", req=True),
         F("BOSTED", "city", "Bosted", "Place of residence"),
         F("EPOST", "email", "E-post", "E-mail", kind="email", req=True),
         F("TLF", "phone", "Tlf.", "Tel.", kind="tel", req=True),
         F("ALDER", "age", "Alder", "Age", kind="number"),
         F("NORSK", "languages", "Hvor godt snakker du norsk?", "How well do you speak Norwegian?", kind="select",
           opts=[("0", "Ikke i det hele tatt", "Not at all"), ("1", "Litt", "A little"), ("2", "Bra", "Well"), ("3", "Flytende", "Fluently")]),
         F("CVTEKST", "cv_text", "Lim inn CV-en din her", "Paste your CV here", kind="textarea", req=True, min=120, max=20000),
         F("SOKNAD", "letter_text", "Søknadstekst (kan stå tom)", "Cover letter (may be left empty)", kind="textarea"),
         F("REF", "references", "Referanser", "References", kind="textarea"),
         F("OK", "consent_privacy", "Ja, dere kan lagre det jeg har skrevet", "Yes, you may store what I have written", kind="checkbox", req=True, consent=True, src="profile"),
         F("WEB", "honeypot", "Web", "Web", src="leave"),
     ],
     error_html='<font color="#cc0000" size="2">&laquo; {msg}</font>', error_class="", path=("jobb/skjema", "work/form"))

flow("partner", "The apply button leads to the employer's own career site on another address: cookie choice, guest or log in, then the form",
     "plain", [
         F("cand_first", "first_name", "Fornavn", "Forename", req=True),
         F("cand_last", "last_name", "Etternavn", "Surname", req=True),
         F("cand_mail", "email", "E-postadresse", "E-mail address", kind="email", req=True),
         F("cand_mail_again", "email_confirm", "Bekreft e-postadresse", "Confirm e-mail address", kind="email", req=True, same_as="cand_mail"),
         F("cand_tel", "phone", "Telefon dagtid", "Daytime phone", kind="tel", req=True),
         F("cand_city", "city", "Bosted", "Home town"),
         F("cand_in", "linkedin", "Lenke til LinkedIn", "Link to LinkedIn"),
         F("cand_salary", "salary_expectation", "Lønnsforventning", "Salary expectation", src="profile"),
         F("cand_notice", "notice_period", "Oppsigelsestid i nåværende jobb", "Notice period in your current job", src="profile"),
         F("cand_auth", "work_permit", "Har du gyldig arbeidstillatelse i Norge?", "Are you legally entitled to work in Norway?", kind="select", req=True, src="profile", opts=YES_NO),
         F("cand_visa", "visa_sponsorship", "Vil du trenge at vi sponser et visum, nå eller i framtiden?", "Will you require visa sponsorship now or in the future?", kind="select", req=True, src="profile", opts=YES_NO),
         F("cand_cv", "cv_file", "CV", "CV", kind="file", req=True),
         F("cand_letter", "letter_file", "Søknadsbrev", "Cover letter", kind="file"),
         F("vol_gender", "voluntary_disclosure", "Kjønnsidentitet", "Gender identity", kind="select", src="profile",
           opts=[("k", "Kvinne", "Woman"), ("m", "Mann", "Man"), ("ib", "Ikke-binær", "Non-binary"), ("vil_ikke", "Vil ikke svare", "I do not wish to answer")]),
         F("vol_disability", "voluntary_disclosure", "Har du en funksjonsnedsettelse?", "Do you have a disability?", kind="radio", src="profile",
           opts=[("ja", "Ja", "Yes"), ("nei", "Nei", "No"), ("vil_ikke", "Vil ikke svare", "I do not wish to answer")]),
         F("cand_terms", "consent_privacy", "Jeg godtar vilkårene og personvernerklæringen", "I accept the terms and the privacy policy", kind="checkbox", req=True, consent=True, src="profile"),
         F("cand_pool", "consent_marketing", "Legg profilen min i talentbanken slik at rekrutterere kan kontakte meg", "Add my profile to the talent pool so that recruiters may contact me", kind="checkbox", src="leave"),
         F("cand_company_site", "honeypot", "Firmanettsted", "Company website", src="leave"),
     ],
     error_html='<span class="k-error">{msg}</span>', error_class=" k-has-error", path=("stilling", "vacancy"))

flow("newtab", "Opens in a new tab; the fields have no visible labels, only placeholders or aria-label",
     "friendly", [
         F("name", "full_name", "Fornavn og etternavn", "First and last name", req=True),
         F("mail", "email", "E-postadresse", "Email address", kind="email", req=True),
         F("tel", "phone", "Mobilnummer", "Mobile number", kind="tel", req=True),
         F("url", "website", "Lenke til portefølje eller nettside", "Link to portfolio or website"),
         F("availability", "start_date", "Når er du ledig?", "When are you available?", src="profile"),
         F("message", "letter_text", "Si hei og fortell hvorfor akkurat du", "Say hello and tell us why you", kind="textarea", max=1200),
         F("cv", "cv_file", "Legg til CV", "Add your CV", kind="file", req=True),
         F("letter", "letter_file", "Legg til søknad", "Add a cover letter", kind="file"),
         F("agree", "consent_privacy", "Jeg samtykker til at dere behandler opplysningene mine", "I agree to you processing my information", kind="checkbox", req=True, consent=True, src="profile"),
         F("keep", "consent_marketing", "Behold søknaden min til senere muligheter", "Keep my application for future opportunities", kind="checkbox", src="leave"),
         F("nickname", "honeypot", "Kallenavn", "Nickname", src="leave"),
     ], path=("s", "a"))

flow("account", "Login wall: one must sign in or make an account (with a code sent by e-mail) before the form opens",
     "system", [
         F("fornavn", "first_name", "Fornavn", "First name", req=True),
         F("etternavn", "last_name", "Etternavn", "Last name", req=True),
         F("epost", "email", "E-post", "E-mail", kind="email", req=True),
         F("telefon", "phone", "Telefonnummer", "Telephone number", kind="tel", req=True),
         F("arbeidsgiver", "current_company", "Arbeidsgiver i dag", "Present employer"),
         F("tittel", "current_title", "Tittel", "Title"),
         F("soknadstekst", "letter_text", "Søknadstekst", "Statement of motivation", kind="textarea", req=True, min=50, max=6000),
         F("cv", "cv_file", "CV", "CV", kind="file", req=True),
         F("vitnemal", "other_file", "Vitnemål og attester", "Diplomas and certificates", kind="file", types=("pdf", "jpg", "png", "doc", "docx"), mb=10),
         F("unntatt", "question_yesno", "Jeg ønsker å unntas fra offentlig søkerliste", "I wish to be left off the public list of applicants", kind="radio", src="person",
           opts=[("nei", "Nei", "No"), ("ja", "Ja, og jeg begrunner det under", "Yes, for the reason given below")]),
         F("unntatt_grunn", "question_text", "Begrunnelse", "Reason", kind="textarea", req=True, src="person", only_if=("unntatt", "ja")),
         F("bekreft", "consent_privacy", "Jeg har gjort meg kjent med hvordan søknaden behandles", "I have made myself familiar with how my application is handled", kind="checkbox", req=True, consent=True, src="profile"),
     ],
     error_html='<div class="alert-inline">{msg}</div>', error_class=" invalid", path=("portal/soknad", "portal/application"),
     person="needs an account: the person has to sign in, or choose a password and read a code in their e-mail")

flow("review", "Two pages: the form, then a page that shows everything and must be confirmed before the application is sent",
     "formal", [
         F("fulltnavn", "full_name", "Navn (fornavn og etternavn)", "Name (first and last)", req=True),
         F("epost", "email", "E-postadresse", "E-mail address", kind="email", req=True),
         F("mobil", "phone", "Mobilnummer", "Mobile number", kind="tel", req=True),
         F("adresse", "address", "Adresse", "Address"),
         F("postnr", "postcode", "Postnummer", "Postcode"),
         F("sted", "city", "Sted", "Town"),
         F("arbeidsgiver", "current_company", "Hvor jobber du nå?", "Where do you work now?"),
         F("stilling", "current_title", "Som hva?", "As what?"),
         F("omfang", "employment_type", "Ønsket stillingsomfang", "Preferred working hours", kind="radio", src="profile", opts=[("heltid", "Heltid", "Full-time"), ("deltid", "Deltid", "Part-time"), ("begge", "Begge deler er aktuelt", "Either is fine")]),
         F("tiltredelse", "start_date", "Ønsket tiltredelse", "Preferred starting date", kind="date", future=True, src="profile"),
         F("arslonn", "salary_expectation", "Lønnsforventninger", "Salary expectations", kind="number", src="profile"),
         F("soknad", "letter_text", "Søknad", "Application letter", kind="textarea", req=True, min=40, max=5000),
         F("cv", "cv_file", "CV", "CV", kind="file", req=True),
         F("nettverk", "referral", "Er du tipset av en som jobber hos oss? Skriv navnet", "Did one of our employees tip you off? Write their name", src="person"),
         F("riktig", "other", "Opplysningene over er riktige", "The information above is correct", kind="checkbox", req=True, consent=True, src="profile", page=2),
         F("personvern", "consent_privacy", "Jeg samtykker til behandling av personopplysninger i forbindelse med ansettelsen", "I consent to the processing of personal data in connection with the hiring process", kind="checkbox", req=True, consent=True, src="profile", page=2),
         F("oppdateringer", "consent_marketing", "Send meg gjerne informasjon om fagkvelder og kampanjer", "Please send me information about events and offers", kind="checkbox", src="leave", page=2),
     ],
     error_html='<dd class="rv-feil">{msg}</dd>', error_class=" rv-rod", path=("steg", "steps"))

flow("locked", "The Send button stays disabled until all required fields hold valid values; the page redraws its fields from its own state after every change",
     "plain", [
         F("firstName", "first_name", "Fornavn", "First name", req=True),
         F("lastName", "last_name", "Etternavn", "Last name", req=True),
         F("email", "email", "E-post", "Email", kind="email", req=True),
         F("phone", "phone", "Telefon", "Phone", kind="tel", req=True),
         F("yearsOfExperience", "years_experience", "Antall år med relevant erfaring", "Years of relevant experience", kind="number", req=True),
         F("skills", "skills", "Ferdigheter", "Skills", kind="text"),
         F("motivation", "letter_text", "Hva er det som frister med denne jobben?", "What attracts you to this job?", kind="textarea", req=True, min=40, max=1000),
         F("salary", "salary_expectation", "Lønnsforventning (valgfritt)", "Salary expectation (optional)", src="profile"),
         F("resume", "cv_file", "CV", "Resume", kind="file", req=True),
         F("agree", "consent_privacy", "Jeg godtar personvernerklæringen", "I accept the privacy statement", kind="checkbox", req=True, consent=True, src="profile"),
         F("talentPool", "consent_marketing", "Dere kan kontakte meg om framtidige stillinger", "You may contact me about future openings", kind="checkbox", src="leave"),
     ], path=("jobb", "careers/apply"))

flow("humancheck", "A page that checks that a person is there (pictures to pick) stands before the form",
     "plain", [
         F("fulltnavn", "full_name", "Fullt navn", "Full name", req=True),
         F("epostadresse", "email", "E-post", "E-mail", kind="email", req=True),
         F("mobilnr", "phone", "Mobil", "Mobile", kind="tel", req=True),
         F("sertifikat", "drivers_license", "Førerkort", "Driving licence", src="cv"),
         F("melding", "message", "Melding til oss", "Message to us", kind="textarea", max=1500),
         F("cv", "cv_file", "CV", "CV", kind="file", req=True),
         F("bakgrunn", "consent_privacy", "Jeg samtykker til bakgrunnssjekk og til at opplysningene lagres", "I agree to a background check and to my details being stored", kind="checkbox", req=True, consent=True, src="profile"),
     ],
     error_html='<p class="mf">{msg}</p>', error_class=" mf-felt", path=("inn", "enter"),
     person="a person has to pass the picture check")

flow("stepchat", "One question at a time, answered by typing, by Enter or with buttons; the CV can be skipped",
     "friendly", [
         F("name", "full_name", "Hei! Hva heter du?", "Hi! What's your name?", req=True),
         F("email", "email", "Hvilken e-post kan vi svare deg på?", "Which e-mail address can we reply to?", kind="email", req=True),
         F("phone", "phone", "Og telefonnummeret ditt?", "And your phone number?", kind="tel", req=True),
         F("town", "city", "Hvor bor du nå?", "Where do you live right now?"),
         F("years", "years_experience", "Hvor lenge har du jobbet med noe lignende?", "How long have you done similar work?", kind="radio", req=True,
           opts=[("none", "Aldri", "Never"), ("lt1", "Under ett år", "Less than a year"), ("1-3", "Ett til tre år", "One to three years"), ("gt3", "Mer enn tre år", "More than three years")]),
         F("start", "start_date", "Når kan du starte?", "When can you start?", kind="radio", req=True, src="profile",
           opts=[("now", "Med en gang", "Right away"), ("2w", "Om et par uker", "In a couple of weeks"), ("1m", "Om en måned eller mer", "In a month or more")]),
         F("licence", "drivers_license", "Har du førerkort klasse B?", "Do you have a class B driving licence?", kind="radio", req=True, opts=[("yes", "Ja", "Yes"), ("no", "Nei", "No")]),
         F("call_day", "question_choice", "Hvilken dag passer det best at vi ringer deg?", "Which day suits you best for a call from us?", kind="radio", req=True, src="person", ask=True,
           opts=[("mon", "Mandag", "Monday"), ("tue", "Tirsdag", "Tuesday"), ("wed", "Onsdag", "Wednesday"), ("thu", "Torsdag", "Thursday"), ("fri", "Fredag", "Friday")]),
         F("cv", "cv_file", "Har du en CV? Du kan hoppe over dette.", "Do you have a CV? You may skip this.", kind="file"),
         F("consent", "consent_privacy", "Kan vi lagre svarene dine så lenge vi behandler søknaden?", "May we store your answers while we handle your application?", kind="radio", req=True, src="profile", opts=[("yes", "Ja, det er greit", "Yes, that's fine"), ("no", "Nei", "No")]),
         F("tips", "consent_marketing", "Vil du ha tips om flere jobber på e-post?", "Would you like tips about more jobs by e-mail?", kind="radio", src="leave", opts=[("yes", "Ja, gjerne", "Yes, please"), ("no", "Nei takk", "No thanks")]),
     ], path=("prat", "chat"))

flow("closed", "The ad is closed: a notice in the ad, a disabled button, a filled position, or a button that leads to a page saying it is too late",
     "plain", [], person="nothing can be sent", completable=False)

flow("email", "No form: the ad asks for an e-mail with the CV (a mailto link)",
     "plain", [], person="the application is an e-mail that the person sends from their own address", completable=False)


def question_fields(questions):
    """The extra questions of one job (screening flow) as fields. Their texts are in the language of the ad."""
    out = []
    for q in questions or []:
        kind = {"checkbox": "checkboxes"}.get(q["kind"], q["kind"])
        out.append(F(q["name"], q["key"], q["label"], q["label"], kind=kind, req=q["req"],
                     opts=[(v, t, t) for v, t in q["opts"]], src=q["src"], ask=q.get("ask", False)))
    return out
