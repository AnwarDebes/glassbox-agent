"""Working alone:  python tests/run_service.py

The agent in the background is killed, the browser is closed and opened again, plans fall due while it is off, a site is down,
a question is left unanswered. What was running has to come back by itself, and nothing may be sent twice.
"""
import asyncio, http.server, json, sys, threading, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from rig import Checks, HERE, RESET, Rig, serve  # noqa: E402

check = Checks()
SENT, DOWN = [], {"on": False}


class Desk(http.server.BaseHTTPRequestHandler):
    """A form whose answer takes its time, a page that can be down, and a page with a price that falls."""
    price = 900

    def log_message(self, *x):
        pass

    def do_GET(self):
        if self.path.startswith("/down") and DOWN["on"]:
            return self.out("<h1>503</h1>", 503)
        if self.path.startswith("/price"):
            return self.out(f"<main><h1>Lamp</h1><p class=price>{Desk.price} kr</p><p>A good lamp for reading, sold since 1998.</p></main>")
        self.out("<h1>Order</h1><form method=post action=/send><label>Name <input name=name></label><button>Send order</button></form>")

    def do_POST(self):
        SENT.append(self.rfile.read(int(self.headers["content-length"])).decode())
        time.sleep(2.5)
        self.out("<h1>Thank you</h1><p>Your order was received.</p>")

    def out(self, body, code=200):
        b = f"<!doctype html><html lang=en><meta charset=utf-8><title>Desk</title><body>{body}</body></html>".encode()
        self.send_response(code)
        self.send_header("content-type", "text/html; charset=utf-8")
        self.send_header("content-length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)


async def main():
    srv, base = serve(HERE / "bench" / "site")
    desk = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Desk)
    threading.Thread(target=desk.serve_forever, daemon=True).start()
    d = f"http://127.0.0.1:{desk.server_address[1]}"
    from playwright.async_api import async_playwright
    async with async_playwright() as pw:
        rig = await Rig(pw).start()
        await rig.js(RESET, [])

        # ---- planned work
        w = await rig.js("t => API.run(t)", f"Every weekday at 8, open {base}/help.html and read the headings")
        p = await rig.js("() => E.plans[0]")
        al = await rig.js("async () => (await chrome.alarms.getAll()).map(a => [a.name, a.scheduledTime])")
        check("a time in the instruction makes it a plan with an alarm of its own, and nothing runs yet", w.get("plan") == p["id"] and p["when"]["days"] == [1, 2, 3, 4, 5] and ["plan", p["next"]] in al and await rig.js("() => E.tasks.length") == 0, (w, p, al))
        before = await rig.js("async () => (await chrome.tabs.query({})).length")
        await rig.js("() => { E.plans[0].next = Date.now() - 3 * HOUR; return tick(); }")
        t = await rig.until("() => { const t = E.tasks[0]; return t && t.ended ? {status: t.status, why: t.why, log: JSON.stringify(t.log), auto: t.auto} : null; }")
        m = await rig.js("() => ({inbox: E.inbox, plan: E.plans[0], tabs: chrome.tabs.query({}).then(x => x.length)})")
        await asyncio.sleep(0.4)
        after = await rig.js("async () => (await chrome.tabs.query({})).length")
        check("a plan that fell due three hours ago runs once now, says why it is late, and leaves no tab behind", t and t["status"] == "done" and "because the browser was closed" in t["log"] and before == after, (t, before, after))
        check("its result is in the inbox and the next time is in the future", len(m["inbox"]) == 1 and "Returns" in m["inbox"][0]["text"] and m["plan"]["next"] > time.time() * 1000 and m["plan"]["runs"] == 1, m)
        await rig.js("() => { E.inbox[0].seen = true; E.runPlan(E.plans[0]); }")
        await rig.until("() => E.tasks.length === 2 && E.tasks[0].ended")
        check("the same result a second time is marked as no news", await rig.js("() => E.inbox.length === 1 && E.inbox[0].same === true"), await rig.js("() => E.inbox"))

        # ---- a plan that fails is tried again later, and the person hears of it once
        DOWN["on"] = True
        await rig.js(RESET, [])
        # half a day away, so that its usual time does not come before the third try
        await rig.js("t => API.run(t)", f"Every day at {(time.localtime().tm_hour + 12) % 24:02d}:00, open {d}/down and click Show offers")
        whys = []
        for k in range(4):
            await rig.js("() => { E.plans[0].next = Date.now() - 1000; E.set.timeout = 1; return tick(); }")
            await rig.until("n => E.tasks.length === n && E.tasks[0].ended", 30, k + 1)
            whys.append(await rig.js("() => [Math.round((E.plans[0].next - Date.now()) / 60000), E.inbox.length, E.plans[0].tries]"))
        check("a failing plan is tried again after 5, 30 and 120 minutes, then reported once and left until its usual time", [x[0] for x in whys[:3]] == [5, 30, 120] and [x[1] for x in whys] == [0, 0, 0, 1] and whys[3][2] == 0 and whys[3][0] > 5, whys)
        DOWN["on"] = False

        # ---- a question does not hold up other work, and is answered from the panel
        await rig.js(RESET, [])
        await rig.js("([a, b]) => { E.plans = []; const q = E.create('Open ' + a + '/form. Type Ada into Name. Click Send order', {auto: true, where: 'new', name: 'Order'}); E.start(q); const o = E.create('Open ' + b + '/help.html. Read the headings', {auto: true, where: 'new', name: 'Other'}); E.start(o); }", [d, base])
        await rig.until("() => E.tasks.find(t => t.name === 'Other').ended && E.tasks.find(t => t.name === 'Order').ask")
        st = await rig.js("() => E.tasks.map(t => [t.name, t.status, t.ask && t.ask.text])")
        check("one task waits for a yes while the other finishes", ["Other", "done", None] in st and any(x[0] == "Order" and x[1] == "waiting" for x in st), st)
        n = len(SENT)
        panel = await rig.panel()
        await panel.click(".ask [data-act=once]")
        await rig.until("() => E.tasks.find(t => t.name === 'Order').ended")
        check("the yes from the panel sends it, exactly once", len(SENT) == n + 1 and "Ada" in SENT[-1], SENT)

        # ---- killed while something is being sent: it may not be sent again
        await panel.close()
        await rig.js(RESET, [])
        n = len(SENT)
        await rig.js("a => { const t = E.create('Open ' + a + '/form. Type Bo into Name. Click Send order. Read the page title', {perm: 'bypass', where: 'new', name: 'Order'}); E.start(t); }", d)
        for _ in range(200):
            if len(SENT) > n:
                break
            await asyncio.sleep(0.05)
        killed = await rig.kill()
        back = await rig.until("() => { const t = E.tasks.find(t => t.name === 'Order'); return t && t.ended && !t.old && t.taken ? {status: t.status, why: t.why, log: JSON.stringify(t.log), out: t.outputs.map(o => o.text)} : null; }", 40)
        check("killed in the middle of sending: it comes back by itself, does not send again, and finishes the rest", killed == 1 and len(SENT) == n + 1 and back and back["status"] == "done" and "not sent a second time" in back["log"], (killed, len(SENT) - n, back))

        # ---- the whole browser is closed in the middle of long work, and opened again
        await rig.js(RESET, [])
        page, tid = await rig.tab(base + "/index.html")
        await rig.js("id => { API.run('Click Add to cart next to Blue Mug. Click Add to cart next to Red Lamp. Repeat 60 times', {tabId: id, perm: 'bypass'}); E.addFact({key: 'name', value: 'Ada'}); API.run('Every day at 6 open nrk.no'); }", tid)
        await rig.until("() => E.tasks[0].count > 30", 30)
        await asyncio.sleep(3.2)
        was = await rig.js("() => E.tasks[0].count")
        folder, rig.mine = rig.folder, False  # the profile stays
        await rig.stop()
        rig = await Rig(pw, folder).start()
        rig.mine = True
        r = await rig.until("() => { const t = E.tasks.find(t => /Repeat/.test(t.text)); return t && t.status === 'done' && !t.old ? {count: t.count, log: JSON.stringify(t.log.slice(-60)), taken: t.taken} : null; }", 60)
        cart = await rig.js("async () => 0") if not r else None
        kept = await rig.js("() => [E.facts.map(f => f.value), E.plans.length, E.set.notify]")
        al = await rig.js("async () => (await chrome.alarms.getAll()).map(a => a.name).sort()")
        check(f"the browser is closed after {was} clicks and opened again: the work goes on by itself to the end", r and r["taken"] >= 1 and r["count"] >= 120, (was, r, cart, await rig.js("() => E.tasks.map(t => [t.status, t.why, t.count, t.taken, JSON.stringify(t.log.slice(-6))])")))
        check("memory, plans, settings and alarms are all still there", kept == [["Ada"], 1, False] and "plan" in al and "beat" in al, (kept, al))

        # ---- a survey that was open when the browser was closed is not opened a second time: its address is good for one visit
        await rig.js(RESET, [])
        page, tid = await rig.tab(base + "/index.html")
        await rig.js("id => { API.run('Click Add to cart next to Blue Mug. Repeat 200 times', {tabId: id, perm: 'bypass'}); E.tasks[0].text = 'Start a survey and answer it until it is finished'; E.tasks[0].forPay = true; }", tid)
        await rig.until("() => E.tasks[0].count > 10", 30)
        await asyncio.sleep(3.2)
        folder, rig.mine = rig.folder, False
        await rig.stop()
        rig = await Rig(pw, folder).start()
        rig.mine = True
        r = await rig.until("() => { const t = E.tasks.find(t => /survey/.test(t.text)); return t && t.ended && !t.old ? [t.status, t.why, t.taken || 0] : null; }", 30)
        pages = await rig.js("async b => (await chrome.tabs.query({})).filter(t => (t.url || '').startsWith(b)).length", base)
        check("a survey that was cut off by closing the browser is not opened again, and the task says why", r and r[0] == "stopped" and "second time" in r[1] and r[2] == 0 and pages == 0, (r, pages))

        # ---- a task that hangs is started again; one that keeps hanging is given up
        await rig.js(RESET, [])
        await rig.js("u => { const t = E.create('Open ' + u + '/help.html. Wait 2 seconds. Read the headings', {where: 'new', name: 'Stuck'}); E.start(t); }", base)
        await rig.until("() => E.tasks[0].i === 1 && E.tasks[0].count >= 1")
        await rig.js("() => { const t = E.tasks[0]; t.beat = t.begun = Date.now() - 6 * MIN; revive(t); }")
        r = await rig.until("() => { const t = E.tasks[0]; return t.ended ? [t.status, t.lives, t.outputs.length, E.tasks.length, E.troubles.length] : null; }")
        check("a task without a sign of life is started again from the saved point and finishes once", r == ["done", 1, 1, 1, 1], r)

        # ---- only the extension's own pages may talk to it
        page, tid = await rig.tab(base + "/index.html")
        r = await rig.js("""async id => (await chrome.scripting.executeScript({target: {tabId: id}, func: () => new Promise(res => { let got = 0; const p = chrome.runtime.connect({name: 'panel'}); p.onMessage.addListener(() => { got++; }); p.onDisconnect.addListener(() => res('refused ' + got)); p.postMessage({n: 1, do: 'forgetAll', args: []}); setTimeout(() => res('open ' + got), 1500); })}))[0].result""", tid)
        check("a script inside a web page is not let in", r == "refused 0", r)

        # ---- backup and restore
        await rig.js("() => { E.addFact({key: 'city', value: 'Oslo'}); E.addFact({key: 'password', value: 'hunter-two', site: 'example.com', secret: true}); API.rules('Never click Delete'); API.run('Every day at 6 open nrk.no'); }")
        b = await rig.js("() => API.backup(false)")
        await rig.js(RESET, [])
        n = await rig.js("b => API.restore(b)", b)
        r = await rig.js("() => [E.facts.map(f => f.value), E.rules, E.plans.length]")
        bad = await rig.js("() => API.restore('{\"a\": 1}').then(() => 'taken', e => e.message)")
        check("a backup holds everything but passwords, comes back whole, and nonsense is refused", "hunter-two" not in b and "Oslo" in r[0] and r[1] == "Never click Delete" and r[2] == 1 and "not a backup" in bad, (b[:300], r, n, bad))
        await rig.stop()
    srv.shutdown()
    desk.shutdown()
    sys.exit(check.end())


sys.stdout.reconfigure(encoding="utf-8", errors="replace")
asyncio.run(main())
