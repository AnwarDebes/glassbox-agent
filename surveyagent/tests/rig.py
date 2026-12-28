"""What the browser tests share: the extension in a real browser, a site on this computer, and the agent in the background."""
import asyncio, base64, functools, http.server, json, os, shlex, shutil, tempfile, threading
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
# with TSETLIN_HOST="www.example.org" the pages are served under a name of the open web: the agent then decides as it does out there, whether the open page is meant at all
HOST = os.environ.get("TSETLIN_HOST", "")
EXT = os.environ.get("TSETLIN_EXT") or str(HERE / "extension")  # another copy can be tested while this one is being worked on
# the lists with weekdays and dates mean the same on every day of the year: pages and agent believe that it is this day (TSETLIN_DAY="" is the real clock)
CLOCK = """() => { if (globalThis.gbxDay_) return; globalThis.gbxDay_ = 1; const R = Date, off = new R('%s').getTime() - R.now(), P = new Proxy(R, {construct: (t, a, n) => a.length ? Reflect.construct(t, a, n === P ? t : n) : new R(R.now() + off),
  apply: () => new R(R.now() + off).toString(), get: (t, k) => k === 'now' ? () => R.now() + off : t[k]}); globalThis.Date = P; }"""
RESET = """f => { E.tasks.filter(t => !t.ended).forEach(t => E.stop(t)); E.tasks = []; E.facts = f; E.rules = ''; E.autos = []; E.plans = []; E.inbox = []; E.sites = {}; E.ways = []; E.troubles = []; E.docs = []; E.apps = []; E.likes = []; taste = null;
  Object.assign(E.set, {mode: 'fast', ...gbxPreset('careful'), brain: 'tm', real: true, timeout: 6, notify: false}); E.set.guard.cookies = 'ask'; E.tally = {day: '', n: 0}; E.changed(); }"""


def serve(folder, login=""):
    """the pages of a folder. With login="name:password" everything under /private/ is asked for it by the browser itself (HTTP login)"""
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *x):
            pass

        def do_GET(self):
            if login and "/private/" in self.path:
                if self.headers.get("Authorization") != "Basic " + base64.b64encode(login.encode()).decode():
                    self.send_response(401)
                    self.send_header("WWW-Authenticate", 'Basic realm="Members"')
                    self.send_header("Content-Length", "26")
                    self.end_headers()
                    self.wfile.write(b"<h1>401 Unauthorized</h1>\n")
                    return
                self.path = self.path.replace("/private/", "/")
            super().do_GET()
    class Server(http.server.ThreadingHTTPServer):
        request_queue_size = 128  # several browsers load their pages at the same moment
    srv = Server(("127.0.0.1", 0), functools.partial(Quiet, directory=str(folder)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://{HOST or '127.0.0.1'}:{srv.server_address[1]}"


class Rig:
    """One browser with the extension. js() runs in the background worker, also right after it was killed."""
    def __init__(self, pw, folder=None, shown=False, size=(1280, 900)):
        self.dead = []  # workers that were killed: the driver may go on listing them, and they never answer again
        self.line = None  # a direct line to a worker that came back while the driver did not notice
        self.clock = CLOCK % os.environ["TSETLIN_DAY"] if os.environ.get("TSETLIN_DAY") else ""
        self.pw, self.folder, self.shown, self.size, self.mine = pw, folder or tempfile.mkdtemp(prefix="gbx-"), shown, size, not folder

    async def start(self):
        self.ctx = await self.pw.chromium.launch_persistent_context(self.folder, channel="chromium", headless=False, viewport={"width": self.size[0], "height": self.size[1]}, timezone_id=os.environ.get("TSETLIN_TZ") or None,
            args=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}"] + ([] if self.shown else ["--headless=new"]) + ([f"--host-resolver-rules=MAP {HOST} 127.0.0.1,MAP * ~NOTFOUND,EXCLUDE 127.0.0.1"] if HOST else []) + [x for x in shlex.split(os.environ.get("TSETLIN_ARGS", "")) if not (HOST and x.startswith("--host-resolver-rules"))])
        if self.clock:
            await self.ctx.add_init_script(f"({self.clock})()")
        for _ in range(100):
            if self.ctx.service_workers:
                break
            await asyncio.sleep(0.1)
        self.id = self.ctx.service_workers[0].url.split("/")[2]
        await self.js("() => E.ready")
        return self

    async def stop(self):
        """Close the browser; a profile that was made for this run goes with it."""
        await self.ctx.close()
        if self.mine:
            for _ in range(20):
                shutil.rmtree(self.folder, ignore_errors=True)
                if not os.path.exists(self.folder):
                    break
                await asyncio.sleep(0.2)

    async def js(self, what, arg=None, patient=True):
        for k in range(900 if self.dead else 200):  # after a crash it is the alarm of the extension that wakes it, within half a minute
            try:
                alive = [w for w in self.ctx.service_workers if w not in self.dead]
                if alive:
                    if self.clock:
                        await alive[-1].evaluate(self.clock)
                    return await alive[-1].evaluate(what, arg)
                if self.dead and k % 10 == 9:
                    return await self.direct(what, arg)
            except LookupError:
                pass
            except Exception as e:  # noqa: BLE001
                if not patient or not any(x in str(e) for x in ("closed", "destroyed", "Target", "not defined", "crashed")):
                    raise
            await asyncio.sleep(0.05)
        raise RuntimeError("the background worker did not come back")

    async def direct(self, what, arg):
        """The same as js(), past the driver: it does not always see a worker that was started again."""
        if not self.line:
            cdp = await self.ctx.new_cdp_session(self.ctx.pages[0])
            t = next((t for t in (await cdp.send("Target.getTargets"))["targetInfos"] if t["type"] == "service_worker" and self.id in t["url"]), None)
            if not t:
                raise LookupError
            line = self.line = {"cdp": cdp, "n": 0, "wait": {}}
            cdp.on("Target.receivedMessageFromTarget", lambda e: (lambda m: line["wait"].pop(m.get("id")).set_result(m) if m.get("id") in line["wait"] else None)(json.loads(e["message"])))
            line["id"] = (await cdp.send("Target.attachToTarget", {"targetId": t["targetId"], "flatten": False}))["sessionId"]
        line = self.line
        line["n"] += 1
        n, answer = line["n"], asyncio.get_running_loop().create_future()
        line["wait"][n] = answer
        code = f"(async a => {{ await E.ready; return ({what})(a); }})({json.dumps(arg)})"
        try:
            await line["cdp"].send("Target.sendMessageToTarget", {"sessionId": line["id"], "message": json.dumps({"id": n, "method": "Runtime.evaluate", "params": {"expression": code, "awaitPromise": True, "returnByValue": True}})})
            m = await asyncio.wait_for(answer, 30)
        except Exception:  # noqa: BLE001
            self.line = None
            raise LookupError
        r = m.get("result", {})
        if r.get("exceptionDetails"):
            raise RuntimeError(str(r["exceptionDetails"].get("exception", {}).get("description") or r["exceptionDetails"])[:400])
        return r.get("result", {}).get("value")

    async def kill(self):
        """The worker goes away in the middle of whatever it is doing, as in a crash."""
        cdp = await self.ctx.new_cdp_session(self.ctx.pages[0])
        n = 0
        self.dead += [w for w in self.ctx.service_workers if w not in self.dead]
        self.line = None
        for t in (await cdp.send("Target.getTargets"))["targetInfos"]:
            if t["type"] == "service_worker" and self.id in t["url"]:
                await cdp.send("Target.closeTarget", {"targetId": t["targetId"]})
                n += 1
        await asyncio.sleep(0.3)
        return n

    async def tab(self, url):
        page = await self.ctx.new_page()
        page.on("dialog", lambda d: None)               # else the test driver answers alert, confirm and prompt itself, before the agent can
        await page.goto(url, wait_until="domcontentloaded")
        tid = await self.js("async u => (await chrome.tabs.query({})).filter(t => t.url === u).pop().id", page.url)
        return page, tid

    async def panel(self, tid=None, width=400, height=900):
        p = await self.ctx.new_page()
        await p.set_viewport_size({"width": width, "height": height})
        await p.goto(f"chrome-extension://{self.id}/panel/panel.html" + (f"?tab={tid}" if tid else ""))
        for _ in range(200):
            if await p.evaluate("() => globalThis.gbxReady === true"):
                return p
            await asyncio.sleep(0.05)
        raise RuntimeError("the panel did not open")

    async def until(self, what, limit=20.0, arg=None):
        """Wait until a piece of JavaScript in the worker gives something, and return that."""
        r = None
        for _ in range(int(limit / 0.1)):
            r = await self.js(what, arg)
            if r:
                return r
            await asyncio.sleep(0.1)
        return r


class Checks:
    def __init__(self):
        self.bad, self.n = 0, 0

    def __call__(self, name, ok, detail=""):
        self.n += 1
        self.bad += not ok
        print(f"{'PASS' if ok else 'FAIL'}  {name}" + ("" if ok else f"\n      {str(detail)[:900]}"), flush=True)
        return ok

    def end(self):
        print(f"all {self.n} passed" if not self.bad else f"{self.bad} of {self.n} failed")
        return 1 if self.bad else 0
