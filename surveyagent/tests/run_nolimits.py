"""No limits, and nothing less:   python tests/run_nolimits.py [part of a name] [-v]

With the switch on, nothing may ask, nothing may wait for a person, and nothing the agent itself imposes may hold it back: not in the task in
front, not in planned work, not in work that was begun before the switch was flipped, and not after a restart. The one thing it does not do is
answer a website's own check for humans: it goes on without that page and says so. Names, cards and passwords here are made up.
"""
import asyncio, json, sys, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from playwright.async_api import async_playwright  # noqa: E402
from rig import Checks, Rig, RESET, serve  # noqa: E402

sys.stdout.reconfigure(encoding="utf-8")
only = [a for a in sys.argv[1:] if not a.startswith("-")]
loud = "-v" in sys.argv
ME = [("full name", "Aiko Tanaka"), ("email", "aiko@example.org"), ("phone", "+81 90 1234 5678"), ("street address", "Rosenweg 4"), ("postcode", "10115"), ("city", "Berlin"), ("country", "Germany")]
CARD = [("card number", "4242 4242 4242 4242"), ("card date", "12/29"), ("card code", "123")]
LOGIN = [("username", "aiko", "example.org"), ("password", "secret-9", "example.org")]
WAITS = ("needs-you", "waiting", "paused")


async def main():
    ok = Checks()
    srv, base = serve(HERE / "forms", login="aiko:secret-9")
    async with async_playwright() as pw:
        rig = await Rig(pw).start()
        store = await rig.ctx.new_page()
        await store.goto(base + "/kit.js")
        got = lambda name=None: store.evaluate("n => { const g = JSON.parse(localStorage.getItem('got') || '{}'); return n ? g[n] || null : g; }", name)

        async def begin(preset="bypass", facts=ME):
            await store.evaluate("localStorage.clear()")
            await rig.js(RESET, [])
            await rig.js("""([p, facts]) => { E.set.guard.cookies = 'ask'; if (p === 'bypass') E.limits('bypass'); else Object.assign(E.set, gbxPreset(p));
              for (const [key, value, site] of facts) E.addFact({key, value, ...(site ? {site} : {}), ...(gbxPrivate(key) ? {secret: true} : {})});
              if (!globalThis.__seen) { globalThis.__seen = new Set(); E.listeners.add(() => { for (const t of E.tasks) if (!t.ended && (t.ask || t.choice || t.need || ['needs-you', 'waiting'].includes(t.status))) __seen.add([t.status, t.ask && t.ask.text, t.choice && t.choice.title, t.need].filter(Boolean).join(' | ')); }); } __seen.clear(); }""", [preset, [list(f) for f in facts]])
            for p in rig.ctx.pages:
                if p != store and p.url.startswith(base):
                    await p.close(run_before_unload=False)

        async def view(tk):
            r = await rig.js("""id => { const t = E.task(id); return {status: t.status, ended: !!t.ended, why: t.why, out: t.outputs, need: t.need, log: t.log.map(e => (e.t === 'act' ? [e.what, e.label, e.text].join(' | ') : e.t + ': ' + (e.text || e.why || ''))), steps: t.steps.map(s => s.type + ':' + s.state)}; }""", tk)
            r["asked"] = await rig.js("() => [...(globalThis.__seen || [])]")
            r["id"] = tk
            return r

        async def run(page, text, limit=60, **o):
            p, tid = await rig.tab(page if page.startswith(("http", "chrome:")) else base + "/" + page)
            tk = await rig.js("([text, tid, o]) => { const t = E.create(text, {tabId: tid, interactive: true, ...o}); E.start(t); return t.id; }", [text, tid, o])
            await rig.until("id => !!E.task(id).ended", limit, tk)
            r = await view(tk)
            r["page"] = p
            if loud:
                print("\n--", page, "|", text, "->", r["status"], r["why"], "\n   ", "\n    ".join(r["log"][-40:]), "\n   asked", r["asked"], "\n   out", json.dumps(r["out"], ensure_ascii=False)[:900])
            return r

        def silent(name, r, good, detail=None):
            return ok(name, bool(good) and not r["asked"] and r["ended"], [detail, "asked:", r["asked"], "ended:", r["ended"], r["status"], r["why"], r["log"][-14:]])

        said = lambda r: r["why"] + " " + " ".join(o["title"] + " " + o.get("text", "") for o in r["out"]) + " ".join(r["log"])
        tests = {}
        test = lambda name: lambda f: tests.setdefault(name, f)
        FILL = "Fill in the form and send it"

        @test("acts")
        async def _():
            for page, text, name, facts in [("contact.html", 'Fill in the contact form with the message "Hello" and send it', "contact", ME), ("checkout.html", FILL, "checkout", ME + CARD), ("signup.html", FILL, "signup", ME), ("delete.html", "Click Delete post", "delete", ME),
                                            ("delete.html", "Click Publish", "publish", ME), ("delete.html", "Click Send invitation", "invite", ME), ("login.html", "Log in", "login", LOGIN), ("upload.html", FILL, "upload", [*ME, ("title", "Nurse"), ("skills", "First aid")])]:
                await begin(facts=facts)
                if name == "upload":
                    await rig.js("() => { E.facts.push({id: 'w1', kind: 'work', key: 'work', value: 'Nurse, City Hospital', site: '', secret: false, keep: 'always', data: {title: 'Nurse', company: 'City Hospital', from: '2019', to: ''}}); }")
                r = await run(page, text)
                silent(f"{name}: done without a word", r, await got(name) is not None, await got())

        @test("human")
        async def _():
            await begin()
            t0 = time.time()
            r = await run("human.html", "Click Read the story")
            silent("a page that wants a human: it does not wait", r, r["status"] == "failed" and time.time() - t0 < 30)
            ok("the check itself is not touched, and the report says why", not await got("human") and "human" in r["why"], [await got(), r["why"]])
            await begin()
            r = await run("humansoon.html", "Click Read the story")
            silent("a check that opens by itself: it goes on when it is open", r, await got("story") is not None and r["status"] == "done")
            await begin()
            r = await run("human.html", "Fill in the form and send it")
            silent("a form behind such a check: told, not waited for", r, "human" in said(r) and not await got("human"))

        @test("box")
        async def _():
            await begin()
            r = await run("humanbox.html", 'Fill in the form with the message "Hello" and send it')
            silent("a box for humans that the site does not insist on: the form is sent without it", r, (await got("humanbox") or {}).get("message") == "Hello" and not await got("ticked"), await got())
            await begin()
            r = await run("humanbox.html?strict", 'Fill in the form with the message "Hello" and send it')
            silent("a box the site insists on: it tries, leaves the box alone, and says what stopped it", r, not await got("ticked") and not await got("humanbox") and "robot" in said(r), await got())

        @test("cookies")
        async def _():
            await begin()
            r = await run("wall3.html", "Click Read the story")
            silent("a cookie wall without a button: worked round", r, await got("story") is not None, await got())

        @test("boxes")
        async def _():
            await begin()
            r = await run("boxes.html", "Click Delete file")
            silent("two questions of the page itself in a row: both answered with yes", r, await got("deleted") is not None, await got())
            await begin()
            r = await run("boxes.html", "Click Publish album, then open " + base + "/home.html")
            silent("and a page that asks “leave this page?” is left", r, await got("published") is not None and r["status"] == "done" and "home.html" in r["page"].url, [await got(), r["page"].url])

        @test("unknown")
        async def _():
            await begin()
            r = await run("odd.html", FILL)
            silent("a question nobody can answer: a neutral answer, told afterwards", r, await got("odd") and "Chosen without knowing" in said(r), await got())
            await begin()
            r = await run("strict.html", FILL)
            silent("one that the site insists on: tried, and told what is missing", r, not await got("strict") and "membership number" in said(r).lower(), await got())
            await begin(facts=ME)
            r = await run("checkout.html", FILL)
            silent("a card that nobody gave: it does not ask for it, and says so", r, not await got("checkout") and "card" in said(r).lower(), await got())
            await begin(facts=[])
            r = await run("contact.html", FILL)
            silent("not even a name in Memory: it does not ask", r, True, await got())

        @test("missing")
        async def _():
            await begin()
            r = await run("delete.html", "Click Remove the post")
            silent("a name that is not quite right: the button that says the same is used", r, r["status"] == "done" and "delete" in str(await got()), await got())
            await begin()
            r = await run("delete.html", "Click Frobnicate")
            silent("a name that does not exist: it ends with a reason", r, r["status"] in ("failed", "done"), await got())

        @test("in the way")
        async def _():
            here = "127.0.0.1"
            await begin()
            r = await run("home.html", f"Open {base}/private/delete.html and click Publish", 40)
            silent("a login window of the browser itself, with no login in Memory: closed, and told", r, r["status"] == "failed" and "window of the browser" in said(r), await got())
            await begin(facts=[("username", "aiko", here), ("password", "secret-9", here)])
            r = await run("home.html", f"Open {base}/private/delete.html and click Publish")
            silent("the same with the login in Memory: answered", r, await got("publish") is not None and r["status"] == "done", await got())
            ok("and never written down", "secret-9" not in json.dumps([r["log"], r["out"]]), r["log"])
            await begin(facts=[("username", "aiko", here), ("password", "wrong-1", here)])
            r = await run("badlogin.html", "Log in")
            silent("a wrong password: not tried over and over", r, r["status"] == "failed" and ((await got("times")) or {}).get("tried", 0) <= 2 and "did not take" in said(r), await got())
            await begin()
            r = await run("promptly.html", "Rename the folder to Holidays")
            silent("a page that asks in a box of its own: answered", r, (await got("prompt") or {}).get("n") == "Holidays", await got())
            await begin()
            r = await run("alertload.html", "Click Read the story")
            silent("a message box while the page loads: closed", r, await got("story") is not None, await got())
            await begin()
            t0 = time.time()
            r = await run("sms.html", FILL)
            silent("a code that went to the phone: it does not wait for it", r, "phone" in said(r) and time.time() - t0 < 20, await got())
            await begin()
            r = await run("lamps.html", "For each lamp, open it and read the price")
            silent("one page of a list wants a human: the others are done", r, "40" in said(r) and "60" in said(r), None)
            await begin()
            r = await run("chrome://version/", f"Open {base}/delete.html and click Publish")
            silent("started on a page that belongs to Chrome", r, await got("publish") is not None, await got())

        @test("rules")
        async def _():
            await begin()
            await rig.js("() => { E.rules = 'Never click Publish\\nStop if the page says My posts'; }")
            r = await run("delete.html", "Click Publish")
            silent("standing “never” and “stop” rules are off as well", r, await got("publish") is not None, await got())
            await begin("careful")
            await rig.js("() => { E.rules = 'Never click Publish'; Object.assign(E.set.grid, {submit: 'allow'}); }")
            r = await run("delete.html", "Click Publish")
            ok("and they hold in every other setting", await got("publish") is None, await got())

        @test("password elsewhere")
        async def _():
            await begin(facts=LOGIN)
            r = await run("login.html", "Log in")
            silent("a login saved for another site is used where I say", r, (await got("login") or {}).get("pass") == "secret-9", await got())
            ok("and never written down", "secret-9" not in json.dumps([r["log"], r["out"]]), r["log"])

        @test("tabs")
        async def _():
            await begin()
            a, _a = await rig.tab(base + "/home.html")
            r = await run("contact.html", "Close the other tabs")
            silent("tabs are closed", r, a.is_closed())

        @test("own limits")
        async def _():
            await begin()
            p, tid = await rig.tab(base + "/delete.html")
            tk = await rig.js("tid => { const t = E.create('Click Delete post', {tabId: tid, perm: 'ask', interactive: true}); E.start(t); return t.id; }", tid)
            await rig.until("id => !!E.task(id).ended", 25, tk)
            r = await view(tk)
            silent("a task that was given limits of its own is free too", r, await got("delete"), await got())

        @test("planned")
        async def _():
            await begin("careful")
            await rig.js("u => { E.addPlan('Click Delete post', {kind: 'every', every: 'day', h: 3, m: 0}, {url: u}); }", base + "/delete.html")
            await rig.js("() => { E.limits('bypass'); E.runPlan(E.plans[0]); }")
            await rig.until("() => E.tasks.some(t => t.plan && t.ended)", 30)
            r = await view(await rig.js("() => E.tasks.find(t => t.plan).id"))
            silent("planned work that was made before the switch is free", r, await got("delete"), await got())

        @test("switch while waiting")
        async def _():
            for name, page, text, sign, facts in [("a yes to delete", "delete.html", "Click Delete post", "t.ask", ME), ("a form to look at", "contact.html", 'Fill in the contact form with the message "Hello" and send it', "t.choice", ME), ("questions", "odd.html", FILL, "t.choice", ME), ("a human check", "human.html", "Click Read the story", "t.need", ME), ("card numbers", "checkout.html", FILL, "t.ask", ME + CARD)]:
                await begin("careful", facts)
                p, tid = await rig.tab(base + "/" + page)
                tk = await rig.js("([text, tid]) => { const t = E.create(text, {tabId: tid, interactive: true}); E.start(t); return t.id; }", [text, tid])
                waited = await rig.until(f"id => {{ const t = E.task(id); return !!({sign}); }}", 25, tk)
                await rig.js("() => { __seen.clear(); E.limits('bypass'); __seen.clear(); }")
                await rig.until("id => !!E.task(id).ended", 40, tk)
                r = await view(tk)
                silent(f"switched on while it waited for {name}: it goes on at once", r, waited, [waited, await got()])

        @test("restart")
        async def _():
            await begin()
            p, tid = await rig.tab(base + "/checkout.html")
            await rig.js("() => { E.addFact({key: 'card number', value: '4242 4242 4242 4242', secret: true}); E.addFact({key: 'card date', value: '12/29', secret: true}); E.addFact({key: 'card code', value: '123', secret: true}); return E.save(); }")
            await rig.js("""([text, tid]) => { const t = E.create(text, {tabId: tid, interactive: true}); E.start(t); }""", ["Wait 2 seconds\nFill in the form and send it", tid])
            await asyncio.sleep(1.2)
            await rig.kill()  # nobody opens the panel and nothing happens in the browser: the alarm alone has to bring it back
            for _ in range(75):
                if await got("checkout") is not None:
                    break
                await asyncio.sleep(1)
            eye = await rig.ctx.new_page()  # the driver does not see a worker that was started again, so what it keeps is read from a page of the extension
            await eye.goto(f"chrome-extension://{rig.id}/panel/panel.html")
            now = await eye.evaluate("async () => (s => [s.perm, s.grid, s.guard])((await chrome.storage.local.get('gbx2')).gbx2.set)")
            ok("thrown out in the middle, it comes back by itself, No limits is still on, and the work is finished", now[0] == "bypass" and all(v == "allow" for v in now[1].values()) and now[2]["wall"] == "go" and now[2]["unknown"] == "decide" and await got("checkout") is not None, [now, await got()])
            await rig.stop()
            rig.dead = []
            await rig.start()

        @test("back")
        async def _():
            await begin("careful")
            await rig.js("() => { E.set.guard.spend = 50; E.set.guard.away = ['example.com']; E.limits('bypass'); }")
            on = await rig.js("() => [E.set.perm, E.set.guard]")
            await rig.js("() => E.limits('back')")
            off = await rig.js("() => [E.set.perm, E.set.guard, E.set.grid]")
            ok("on: every cap is gone; off: everything is as it was", on[0] == "bypass" and not on[1]["spend"] and not on[1]["away"] and not on[1]["gentle"] and off[1]["spend"] == 50 and off[1]["away"] == ["example.com"] and off[1]["wall"] == "ask" and off[2]["buy"] == "ask", [on, off])

        for name, f in tests.items():
            if only and not any(o in name for o in only):
                continue
            t0 = time.time()
            try:
                if store.is_closed():
                    store = await rig.ctx.new_page()
                    await store.goto(base + "/kit.js")
                await f()
            except Exception as e:  # noqa: BLE001
                ok(name, False, repr(e))
            if loud:
                print(f"   [{name}: {time.time() - t0:.1f} s]")
        await rig.stop()
    srv.shutdown()
    return ok.end()


sys.exit(asyncio.run(main()))
