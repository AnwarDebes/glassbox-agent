"""A practice job market for tests: a job board, about eighty ads and twenty-one ways to apply.

    from jobsite import JobSite

    site = JobSite()          # any free port, or JobSite(port=8790)
    base = site.start()       # "http://127.0.0.1:53211"
    ...                       # let the browser look for jobs and apply
    site.applications         # what was sent in
    site.jobs                 # the truth about every ad
    site.reset()              # forget everything that was sent in
    site.stop()

From the command line:  python jobsite.py --port 8790

Only the standard library is used. All companies, people and jobs are made up.
"""
import argparse
import copy
import datetime
import json
import pathlib
import re
import secrets
import socket
import sys
import threading
import traceback
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = str(pathlib.Path(__file__).resolve().parent)
if HERE not in sys.path:
    sys.path.insert(0, HERE)

from jobsite_parts import ads_en, ads_no, board, handlers  # noqa: E402
from jobsite_parts.flows import FLOWS  # noqa: E402
from jobsite_parts.handlers import Reply, go, js, page  # noqa: E402
from jobsite_parts.render import esc, render  # noqa: E402

MAX_BODY = 80 * 1024 * 1024
LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


# ------------------------------------------------------------------ requests

def read_multipart(body, boundary):
    """Returns ([(name, text)], [file dicts]) from a multipart/form-data body."""
    pairs, files = [], []
    for part in (b"\r\n" + body).split(b"\r\n--" + boundary)[1:]:
        if part.startswith(b"--"):
            break
        head, _, data = part.partition(b"\r\n\r\n")
        head = head.decode("utf-8", "replace")
        name = re.search(r'[;\s]name="([^"]*)"', head)
        if not name:
            continue
        name = name.group(1).replace("%22", '"')
        filename = re.search(r'[;\s]filename="([^"]*)"', head)
        if filename is None:
            pairs.append((name, data.decode("utf-8", "replace")))
        elif filename.group(1):  # an empty name means that no file was chosen
            files.append(dict(field=name, filename=filename.group(1).replace("%22", '"').replace("\\", "/").rsplit("/", 1)[-1],
                              size=len(data), head=data[:8].hex(), data=data))
    return pairs, files


def together(pairs):
    """One value stays a string, several values with the same name become a list."""
    out = {}
    for name, value in pairs:
        value = value.replace("\r\n", "\n")
        if name not in out:
            out[name] = value
        elif isinstance(out[name], list):
            out[name].append(value)
        else:
            out[name] = [out[name], value]
    return out


class Request:
    def __init__(self, handler, partner):
        parts = urllib.parse.urlsplit(handler.path)
        self.method = "GET" if handler.command == "HEAD" else handler.command
        self.path = urllib.parse.unquote(parts.path)
        self.raw_query = parts.query
        self.query = dict(urllib.parse.parse_qsl(parts.query, keep_blank_values=True))
        self.partner = partner
        self.cookies = {}
        for bit in (handler.headers.get("Cookie") or "").split(";"):
            name, _, value = bit.strip().partition("=")
            if name:
                self.cookies[name] = urllib.parse.unquote(value)
        self.lang = "en" if self.cookies.get("jn_spraak") == "en" else "nb"
        self.values, self.files, self.body = {}, [], b""
        if self.method == "POST":
            self.body = handler.rfile.read(int(handler.headers.get("Content-Length") or 0))
            kind = handler.headers.get("Content-Type") or ""
            if kind.startswith("multipart/form-data"):
                boundary = re.search(r'boundary="?([^";]+)', kind)
                pairs, self.files = read_multipart(self.body, boundary.group(1).encode("latin-1")) if boundary else ([], [])
                self.values = together(pairs)
            elif kind.startswith("application/x-www-form-urlencoded"):
                self.values = together(urllib.parse.parse_qsl(self.body.decode("utf-8", "replace"), keep_blank_values=True))


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "Naust/1.0"
    sys_version = ""

    def answer(self):
        site = self.server.site
        if int(self.headers.get("Content-Length") or 0) > MAX_BODY:
            self.close_connection = True
            reply = page("<h1>413</h1>", 413)
        else:
            try:
                reply = site.reply(Request(self, self.server.partner))
            except Exception:  # shown in the terminal and kept, so that a test can see it
                site.errors.append(traceback.format_exc())
                traceback.print_exc()
                reply = page("<h1>500</h1><p>Noe gikk galt. / Something went wrong.</p>", 500)
        try:
            self.send_response(reply.status)
            if reply.status != 204:
                self.send_header("Content-Type", reply.kind)
            self.send_header("Content-Length", str(len(reply.body)))
            self.send_header("Cache-Control", "no-store")
            for name, value in reply.headers:
                self.send_header(name, value)
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(reply.body)
        except (ConnectionError, TimeoutError):
            self.close_connection = True

    do_GET = do_POST = do_HEAD = answer

    def handle_one_request(self):
        try:
            super().handle_one_request()
        except (ConnectionError, TimeoutError):
            self.close_connection = True

    def log_message(self, form, *args):
        if self.server.site.log:
            sys.stderr.write(f"{self.log_date_time_string()} {'partner ' if self.server.partner else ''}{form % args}\n")


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = sys.platform != "win32"  # on Windows this would let two programs share the port
    partner = False


class Server6(Server):
    address_family = socket.AF_INET6


# ---------------------------------------------------------------------- site

class JobSite:
    """The practice job market. See the top of this file for how to use it.

    applications   one dict per accepted application: job_id, form_id, fields, files, time, reference, email
                   (files are dicts with field, filename, size and head, the first eight bytes in hex)
    attempts       every try to send a finished form, refused ones too (refused: "errors", "duplicate" or "honeypot")
    jobs           the truth about every ad
    flows          the application systems: id, special, needs_person, completable, jobs
    mails          what the site "sent" by e-mail, for example the code for a new account
    human_checks   the picture checks that were shown, with the right answer, so that a test can play the person
    events         other things that happened: cookie choices, log-ins, job alerts, tips to a friend
    errors         tracebacks, if the site itself has failed
    """

    def __init__(self, port=0, partner_port=0, today=None, log=False):
        self.port, self.partner_port, self.log = port, partner_port or 0, log
        if isinstance(today, str):
            today = datetime.date.fromisoformat(today)
        self.today = today or datetime.date.today()
        self.lock = threading.RLock()
        self.base_url = self.partner_url = ""
        self.on_application = None  # optional function that is called with each new application
        self._servers = []
        self.errors = []
        self.reset()
        self.ads = [self._prepare(ad) for ad in ads_no.ADS + ads_en.ADS]
        self._by_id = {ad["id"]: ad for ad in self.ads}
        self.jobs = [self._truth(ad) for ad in self.ads]

    # -- starting and stopping

    def start(self):
        if self._servers:
            return self.base_url
        main = Server(("127.0.0.1", self.port), Handler)
        self.port = main.server_address[1]
        partner = Server(("127.0.0.1", self.partner_port), Handler)
        self.partner_port = partner.server_address[1]
        partner.partner = True
        self._servers = [main, partner]
        try:  # "localhost" is often looked up as ::1 first; answer there too when it can be done
            twin = Server6(("::1", self.partner_port), Handler)
            twin.partner = True
            self._servers.append(twin)
        except OSError:
            pass
        self.base_url = f"http://127.0.0.1:{self.port}"
        self.partner_url = f"http://localhost:{self.partner_port}"
        for job in self.jobs:
            job["url"] = f"{self.base_url}/job/{job['id']}"
        for server in self._servers:
            server.site = self
            threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.1}, daemon=True).start()
        return self.base_url

    def stop(self):
        servers, self._servers = self._servers, []
        for server in servers:
            server.shutdown()
            server.server_close()

    def __enter__(self):
        self.start()
        return self

    def __exit__(self, *_):
        self.stop()

    def reset(self):
        """Forget everything that has been sent in. The jobs and the addresses stay the same."""
        with self.lock:
            self.applications, self.attempts, self.mails, self.events, self.errors = [], [], [], [], []
            self.drafts, self.accounts, self.sessions, self.human_checks = {}, {}, {}, {}

    # -- the jobs

    def _prepare(self, ad):
        ad = copy.deepcopy(ad)
        ad.setdefault("workplace", "on-site")
        ad.setdefault("form_lang", "en" if ad["lang"] == "en" else "nb")
        ad["published_date"] = self.today - datetime.timedelta(days=ad["published"])
        ad["deadline_date"] = None if ad["deadline"] is None else self.today + datetime.timedelta(days=ad["deadline"])
        ad["index"] = board.index(ad)
        return ad

    def _truth(self, ad):
        contact = dict(zip(("name", "role", "phone", "email"), ad["contact"])) if ad["contact"] else None
        end = ad["deadline_date"]
        return dict(id=ad["id"], title=ad["title"], employer=ad["employer"], place=ad["place"], county=ad["county"], language=ad["lang"],
                    required_skills=list(ad["must"]), nice_skills=list(ad["nice"]), years=ad["years"], seniority=ad["seniority"],
                    employment_type=ad["type"], contract=ad["contract"], extent=ad["extent"], published=ad["published_date"].isoformat(),
                    deadline=end.isoformat() if end else None, deadline_text=None if end else ad["deadline_text"],
                    deadline_passed=bool(end and end < self.today), open=ad["form"] != "closed", remote=ad["workplace"] == "remote",
                    workplace=ad["workplace"], contact=contact, form=ad["form"], form_language=ad["form_lang"], layout=ad["layout"],
                    jsonld=ad["ld"], url="")

    @property
    def flows(self):
        return [dict(id=f["id"], special=f["special"], needs_person=f["person"], completable=f["completable"],
                     asks_person=sorted({g["name"] for ad in self.ads if ad["form"] == f["id"] for g in handlers.fields_of(ad) if g["ask_person"]}),
                     jobs=[ad["id"] for ad in self.ads if ad["form"] == f["id"]]) for f in FLOWS.values()]

    def ad(self, job_id):
        return self._by_id.get(job_id)

    def fields_for(self, job_id):
        """The fields of the application form of one job, with the texts in the language of the form.

        only_if is None, or [field, value, ...]: the field is only asked for when that other field has one of the values.
        """
        ad = self.ad(job_id)
        k = 2 if ad["form_lang"] == "en" else 1
        return [dict(name=f["name"], key=f["key"], label=f["label"][ad["form_lang"]], kind=f["kind"], required=f["required"],
                     options=[(o[0], o[k]) for o in f["options"]], answer_from=f["answer_from"], ask_person=f["ask_person"],
                     only_if=list(f["rule"]["only_if"]) if "only_if" in f["rule"] else None)
                for f in handlers.fields_of(ad)]

    def form_path(self, ad):
        if ad["form"] == "modal":
            return f"/job/{ad['id']}/dialog"
        if ad["form"] == "iframe":
            return f"/embed/{ad['id']}"
        return f"/{FLOWS[ad['form']]['path'][ad['form_lang']]}/{ad['id']}"

    def apply_url(self, ad):
        if ad["form"] == "iframe":
            return "#skjema"
        if ad["form"] == "partner":
            return self.partner_url + self.form_path(ad)
        return self.form_path(ad)

    def embed_url(self, ad):
        return self.partner_url + self.form_path(ad)

    # -- what the handlers use

    def stamp(self):
        return datetime.datetime.now().isoformat(timespec="milliseconds")

    def event(self, kind, **more):
        self.events.append(dict(kind=kind, time=self.stamp(), **more))

    def keep(self, data, token=None):
        """Keeps a half-finished application (or an uploaded file) and returns its token."""
        token = token if token in self.drafts else secrets.token_hex(10)
        self.drafts[token] = data
        return token

    def user(self, req):
        return self.accounts.get(self.sessions.get(req.cookies.get("portal", ""), ""))

    def add_account(self, email, password, name):
        """An account the person already had, for the flow with a login wall."""
        email = email.strip().lower()
        self.accounts[email] = dict(email=email, name=name, password=password, verified=True, code="")

    def has_applied(self, job_id, email):
        email = email.strip().lower()
        return any(a["job_id"] == job_id and a["email"].lower() == email for a in self.applications)

    def record(self, ad, values, files, email):
        application = dict(job_id=ad["id"], form_id=ad["form"], fields=handlers.clean(values), files=[handlers.public_file(f) for f in files],
                           time=self.stamp(), reference=f"{ad['id']}-{''.join(secrets.choice(LETTERS) for _ in range(5))}",
                           email=email.strip(), receipt=secrets.token_hex(8))
        self.applications.append(application)
        if self.on_application:
            self.on_application(application)
        return application

    # -- addresses

    def reply(self, req):
        if req.path == "/liste/land":  # slow on purpose, so it must not hold the lock
            return handlers.countries(req)
        with self.lock:
            return self._partner(req) if req.partner else self._main(req)

    def _form(self, req, forms):
        """An address that belongs to an application form: /word/12345/rest."""
        m = re.fullmatch(r"/([a-z/-]+?)/(\d+)(/dialog)?((?:/[a-z0-9-]+)*)", req.path.rstrip("/"))
        ad = self.ad(int(m.group(2))) if m else None
        if not ad or ad["form"] not in forms:
            return None
        path = self.form_path(ad)
        if not (req.path + "/").startswith(path + "/"):
            return None
        return handlers.HANDLERS[ad["form"]](self, req, ad, req.path[len(path):].rstrip("/"))

    def _common(self, req):
        if req.path == "/favicon.ico":
            return Reply("", 204)
        if req.path == "/kaker" and req.method == "POST":
            self.event("cookies", host="partner" if req.partner else "board", choice=req.body.decode("utf-8", "replace"))
            return Reply("", 204)
        m = re.fullmatch(r"/kvittering/([0-9a-f]+)", req.path)
        return handlers.show_receipt(self, req, m.group(1)) if m else None

    def _main(self, req):
        path = req.path.rstrip("/") or "/"
        reply = self._common(req)
        if reply:
            return reply
        if path == "/":
            return page(board.home(self, req))
        if path == "/stillinger":
            return page(board.results(self, req))
        if path in board.TEXTS:
            return page(board.text_page(req, path))
        if path == "/spraak":
            back = req.query.get("tilbake", "/")
            back = back if re.match(r"/(?![/\\])", back) else "/"
            return go(back, [("Set-Cookie", f"jn_spraak={'en' if req.query.get('til') == 'en' else 'nb'}; Path=/; Max-Age=8640000")])
        m = re.fullmatch(r"/job/(\d+)", path)
        if m and self.ad(int(m.group(1))):
            return page(board.ad_page(self, req, self.ad(int(m.group(1)))))
        m = re.fullmatch(r"/bilde/([0-9a-f]+)/(\d)\.svg", path)
        if m:
            return handlers.picture(self, m.group(1), int(m.group(2)))
        m = re.fullmatch(r"/konto/(logg-inn|ny|kode|glemt|logg-ut)", path)
        if m:
            return handlers.konto(self, req, m.group(1))
        if path in ("/varsel", "/tips-en-venn") and req.method == "POST":
            return self._small_form(req, path)
        reply = self._form(req, set(FLOWS) - {"partner", "iframe"})
        if reply:
            return reply
        en = req.lang == "en"
        text = (("Page not found", "The page does not exist, or the vacancy has been removed.") if en
                else ("Fant ikke siden", "Siden finnes ikke, eller stillingen er tatt bort."))
        return page(board.shell(req, text[0], f'<h1>{text[0]}</h1><p>{text[1]}</p><p><a href="/stillinger">{"All vacancies" if en else "Alle stillinger"}</a></p>'), 404)

    def _small_form(self, req, path):
        """Job alerts and tips to a friend: forms on the board that have nothing to do with applying."""
        en, alert = req.lang == "en", path == "/varsel"
        mail = req.values.get("varsel_epost" if alert else "venn_epost", "")
        self.event("job_alert" if alert else "friend_tip", email=mail)
        if "@" not in mail:
            text = "Please write an e-mail address." if en else "Skriv en e-postadresse."
        elif alert:
            text = f"We will write to {mail} when there are new jobs." if en else f"Vi skriver til {mail} når det kommer nye jobber."
        else:
            text = f"We have sent a tip to {mail}." if en else f"Vi har sendt et tips til {mail}."
        head = "Job alert" if en and alert else "Tip" if en else "Jobbvarsel" if alert else "Tips"
        return page(board.shell(req, head, f'<h1>{head}</h1><p role="status">{esc(text)}</p>'))

    def _partner(self, req):
        reply = self._common(req) or self._form(req, {"partner", "iframe"})
        if reply:
            return reply
        if req.path == "/personvern":
            head, body = (part[1 if req.lang == "en" else 0] for part in board.TEXTS["/personvern"])
            return page(f'<!doctype html><html lang="{req.lang}"><head><meta charset="utf-8"><title>{head}</title></head><body style="font:16px/1.6 Helvetica,sans-serif;max-width:640px;margin:40px auto"><h1>{head}</h1>{body}</body></html>')
        return page(f'<!doctype html><html lang="nb"><head><meta charset="utf-8"><title>404</title></head><body><h1>404</h1><p><a href="{esc(self.base_url)}/">Jobbnaustet</a></p></body></html>', 404)


def main():
    args = argparse.ArgumentParser(description="A practice job market on this machine.")
    args.add_argument("--port", type=int, default=8790, help="port of the job board (default 8790)")
    args.add_argument("--partner-port", type=int, default=0, help="port of the employers' own sites (default: any free port)")
    args.add_argument("--today", help="pretend that today is this date (YYYY-MM-DD)")
    args.add_argument("--quiet", action="store_true", help="do not show the requests")
    args = args.parse_args()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    site = JobSite(args.port, args.partner_port, args.today, log=not args.quiet)
    site.on_application = lambda a: print("APPLICATION " + json.dumps(a, ensure_ascii=False), flush=True)
    print(f"Job board:          {site.start()}  ({len(site.jobs)} jobs)")
    print(f"Employers' sites:   {site.partner_url}")
    print("Stop with Ctrl+C.", flush=True)
    shown = 0
    try:
        while True:
            threading.Event().wait(0.5)
            for mail in site.mails[shown:]:
                print(f"MAIL to {mail['to']}: {mail['text']}", flush=True)
            shown = len(site.mails)
    except KeyboardInterrupt:
        site.stop()


if __name__ == "__main__":
    main()
