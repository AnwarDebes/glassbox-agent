"""The agent through the real extension:  python tests/run_agent.py [--channel chromium|chrome] [--shots DIR]

Checks what the benchmark does not: forms and questionnaires answered from Memory, permissions and approvals, memory and
secrets, several tasks at once, the paces, the hand-over on human verification, and the panel itself.
"""
import argparse, asyncio, functools, http.server, json, sys, tempfile, threading
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
from rig import RESET

EXT, PAGES = str(HERE / "extension"), HERE / "tests" / "pages"
SECRET = "tsetlin-demo-1"   # the test site's only password; it must never show up in a log, a report or a kept instruction
fails = 0


def check(name, ok, detail=""):
    global fails
    fails += not ok
    print(f"{'PASS' if ok else 'FAIL'}  {name}" + ("" if ok else f"\n      {str(detail)[:600]}"))


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--channel", default="chromium")
    ap.add_argument("--shots", default="")
    a = ap.parse_args()

    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *x):
            pass
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(HERE / "bench" / "site")))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{srv.server_address[1]}"
    from playwright.async_api import async_playwright
    async with async_playwright() as pw:
        ctx = await pw.chromium.launch_persistent_context(
            tempfile.mkdtemp(prefix="gbx-agent-"), channel=a.channel, headless=False, viewport={"width": 1280, "height": 900},
            args=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}", "--disable-features=DisableLoadExtensionCommandLineSwitch", "--headless=new"])
        for _ in range(50):
            if ctx.service_workers:
                break
            await asyncio.sleep(0.2)
        if not ctx.service_workers:
            sys.exit("EXTENSION DID NOT LOAD in channel " + a.channel)
        sw = ctx.service_workers[0]
        ext_id = sw.url.split("/")[2]
        probe = ctx.pages[0]
        await probe.goto(base + "/blank.html")
        state = lambda: probe.evaluate("() => JSON.parse(localStorage.getItem('bench') || '{}')")

        tab_of = {}

        async def open_pair(url, facts=()):
            await probe.evaluate("localStorage.clear()")
            page = await ctx.new_page()
            await page.goto(url, wait_until="domcontentloaded")
            tab_id = await sw.evaluate("async u => { const ts = await chrome.tabs.query({}); const t = ts.find(t => t.url === u); return t && t.id; }", page.url)
            panel = await ctx.new_page()
            await panel.goto(f"chrome-extension://{ext_id}/panel/panel.html?tab={tab_id}")
            for _ in range(100):
                if await panel.evaluate("() => globalThis.gbxReady === true"):
                    break
                await asyncio.sleep(0.05)
            await sw.evaluate(RESET, list(facts))
            tab_of[panel] = tab_id
            await sw.evaluate("id => chrome.tabs.update(id, {active: true})", tab_id)  # in front, as for a person using the side panel
            return page, panel

        async def close(*pages):
            for p in pages:
                await p.close()

        run = lambda panel, text, **o: sw.evaluate("([t, o]) => E.run(t, o)", [text, {"tabId": tab_of[panel], "perm": "bypass", "mode": "fast", "timeout": 3, **o}])
        start = lambda panel, text, **o: sw.evaluate("([t, o]) => { E.run(t, o); }", [text, {"tabId": tab_of[panel], "mode": "fast", "timeout": 3, **o}])
        task = lambda panel: sw.evaluate("() => { const t = E.tasks[0]; return {status: t.status, why: t.why, ask: t.ask && t.ask.text, need: t.need, count: t.count, text: t.text, log: JSON.stringify(t.log)}; }")

        async def until(panel, cond, limit=20.0):
            for _ in range(int(limit / 0.05)):
                t = await task(panel)
                if cond(t):
                    return t
                await asyncio.sleep(0.05)
            return await task(panel)
        ended = lambda t: t["status"] in ("done", "failed", "stopped")

        # ---- 1. questionnaires: what Memory knows is used, what it does not know is chosen as neutrally as can be, or said to be missing
        known = lambda l: [{"id": f"m{i}", "key": k, "value": v, "site": "", "secret": False, "keep": "always"} for i, (k, v) in enumerate(l)]
        ada = known([("first name", "Ada"), ("e-mail", "ada@example.com"), ("postcode", "4021"), ("city", "Stavanger"), ("birth year", "1988"), ("gender", "female"), ("country", "Norway"),
                     ("work situation", "part-time"), ("highest education", "Bachelor"), ("children living at home", "yes")])
        for name, want in (("feedback.html", {"age": ["36-50"], "sex": ["Female"], "mail": ["ada@example.com"], "born": ["1988"], "ontime": ["Not sure"]}), ("cafe.html", {"post": ["4021"], "first": ["Ada"], "store": ["yes"], "food": ["Average"]}),
                           ("join.html", {"fname": ["Ada"], "mail": ["ada@example.com"], "town": ["Stavanger"], "zip": ["4021"], "byear": ["1988"], "g": ["Woman"], "land": ["Norway"], "job": ["part"], "edu": ["Bachelor's degree"], "kids": ["yes"], "terms": ["yes"]})):
            page, panel = await open_pair((PAGES / name).as_uri(), ada)
            r = await run(panel, "Answer the survey")
            got = json.loads(await page.inner_text("pre")) if await page.locator("pre").count() else {}
            check(f"{name}: every question is answered, those about the person from Memory", r["status"] == "done" and all(got.get(k) == v for k, v in want.items()), (r["status"], r["why"], got))
            await close(page, panel)
        page, panel = await open_pair((PAGES / "join.html").as_uri())
        r = await run(panel, "Answer the survey")
        typed = await page.evaluate("() => [...document.querySelectorAll('input[type=text],input[type=email]')].map(x => x.value).join('')")
        check("with an empty Memory no name or address is made up, and the task says what is missing", r["status"] == "failed" and typed == "" and "Given name" in r["why"] and "ZIP code" in r["why"], (r["status"], r["why"], typed))
        await close(page, panel)

        # ---- 2. rules and memory steer the answers
        page, panel = await open_pair((PAGES / "norwegian_profile.html").as_uri())
        r = await run(panel, "For gender, choose Kvinne. My age is 31. Answer the survey")
        got = json.loads(await page.inner_text("#result"))
        check("a rule and a remembered fact decide the answers: Kvinne and 31 on both steps",
              got.get("kjonn") == got.get("kjonn2") == "Kvinne" and str(got.get("alder")) == str(got.get("alder2")) == "31" and r["status"] == "done", (r["status"], r["why"], got))
        facts = await sw.evaluate("() => E.facts.map(f => [f.key, f.value])")
        check("\u201cMy age is 31\u201d became a fact in memory", ["age", "31"] in facts, facts)
        await close(page, panel)

        # ---- 3. permissions
        page, panel = await open_pair((PAGES / "feedback.html").as_uri(), ada)
        await start(panel, "Answer the survey", perm="careful", interactive=True)
        asked = []
        for _ in range(500):
            t = await task(panel)
            if ended(t):
                break
            now = await sw.evaluate("() => { const c = E.tasks[0].choice; return c && {title: c.title, sheet: (c.sheet || []).length, fields: (c.fields || []).map(f => f.q)}; }")
            if now and await panel.locator("#tasks .ask [data-act=choose]").count():
                await asyncio.sleep(0.2)  # the panel draws the question a moment later
                asked.append(now)
                for i, q in enumerate(now["fields"]):
                    answer = {"Do you drive your own car?": "Yes", "Overall, how would you rate our service?": "Good", "My last order arrived on time.": "Mostly agree", "Which of these do you own? Tick every one that applies.": "Laptop"}.get(q, "Longer opening hours")
                    f = panel.locator(f'#tasks .ask [data-field="{i}"]')
                    tag = await f.evaluate("e => e.tagName")
                    if tag == "FIELDSET":  # one button for each choice
                        await f.locator("[data-pick]", has_text=answer).first.click()
                    else:
                        await (f.select_option(answer) if tag == "SELECT" else f.fill(answer))
                await panel.dispatch_event("#tasks .ask [data-act=answers]" if now["fields"] else "#tasks .ask [data-act=choose] >> nth=0", "click")
                await until(panel, lambda t: t["status"] != "needs-you", 5)
            await asyncio.sleep(0.05)
        got = json.loads(await page.inner_text("pre")) if await page.locator("pre").count() else {}
        keeps = await sw.evaluate("() => E.facts.filter(f => f.kind === 'answer').length")
        check("careful: what nobody knows is asked on one card a page, and the form is handed in only after a yes", t["status"] == "done" and len(asked) == 4 and asked[-1]["title"] == "Send this form?" and asked[-1]["sheet"] >= 8 and got.get("car") == ["yes"] and got.get("rate") == ["Good"] and got.get("own") == ["Laptop"], (asked, got, t["status"], t["why"]))
        check("careful: the answers given in the panel are kept in Memory", keeps >= 3, keeps)
        await close(page, panel)

        page, panel = await open_pair(base + "/contact.html")
        await start(panel, 'Type "Ada" into Name. Click Reset.', perm="ask")
        asks = []
        for _ in range(400):
            t = await task(panel)
            if ended(t):
                break
            if t["ask"]:
                asks.append(t["ask"])
                await panel.dispatch_event("#tasks .ask [data-act=once]", "click")
            await asyncio.sleep(0.05)
        check("ask every action: each of the two actions waits for approval", len(asks) == 2 and t["status"] == "done" and (await state()).get("reset") is True, (asks, t["status"], t["why"]))
        await close(page, panel)

        page, panel = await open_pair(base + "/contact.html")
        await start(panel, "Click Send message", perm="careful")
        t = await until(panel, lambda t: t["ask"] or ended(t))
        await panel.dispatch_event("#tasks .ask [data-act=deny]", "click")
        t2 = await until(panel, ended)
        check("a denied approval stops the task and nothing is sent", bool(t["ask"]) and t2["status"] == "stopped" and "contact" not in await state(), (t["ask"], t2))
        await close(page, panel)

        page, panel = await open_pair(base + "/contact.html")
        await start(panel, "Click Send message", perm="careful")
        t = await until(panel, lambda t: t["ask"] or ended(t))
        await page.goto(base + "/help.html")
        await panel.dispatch_event("#tasks .ask [data-act=once]", "click")
        t2 = await until(panel, lambda t: ended(t) or t["status"] == "needs-you")
        check("a yes that comes after the page has changed is not used for something else", bool(t["ask"]) and t2["status"] in ("failed", "needs-you") and "contact" not in await state(), (t["ask"], t2["status"], t2["why"]))
        await close(page, panel)

        # ---- 4. memory and secrets
        page, panel = await open_pair(base + "/login.html")
        r = await run(panel, f"Remember my password for 127.0.0.1 is {SECRET}. Remember my username is demo. Log in")
        t = await task(panel)
        report = await sw.evaluate("() => E.report(E.tasks[0])")
        st = await state()
        check("\u201cRemember my password \u2026\u201d then \u201cLog in\u201d signs in with the saved login", r["status"] == "done" and st.get("login") == "demo", (r["status"], r["why"], st))
        check("the password is in memory only: not in the kept instruction, the log, the result or the report",
              SECRET not in t["text"] and SECRET not in t["log"] and SECRET not in json.dumps(r) and SECRET not in report and "[saved in memory]" in t["text"], t["text"])
        await sw.evaluate("() => { const f = E.facts.find(f => f.key === 'password'); E.delFact(f.id); }")
        await page.goto(base + "/login.html")
        r2 = await run(panel, "Log in")
        kept = await sw.evaluate("() => JSON.stringify(E.facts) + JSON.stringify(E.tasks.map(t => [t.text, t.log]))")
        check("after the fact is deleted the agent no longer knows the password and says so", r2["status"] == "failed" and "no password" in r2["why"] and SECRET not in kept, (r2["status"], r2["why"]))
        await close(page, panel)

        other = [{"id": "x1", "key": "password", "value": SECRET, "site": "example.com", "secret": True, "keep": "always"}]
        page, panel = await open_pair(base + "/login.html", other)
        r = await run(panel, "Type my password into Password", perm="careful")
        check("a secret saved for another site is not typed here", r["status"] == "failed" and "only used on the site it was saved for" in r["why"] and "f_pass" not in await state(), (r["status"], r["why"]))
        await close(page, panel)

        login = [{"id": "b1", "key": "username", "value": "demo", "site": "127.0.0.1", "secret": False, "keep": "always"},
                 {"id": "b2", "key": "password", "value": SECRET, "site": "127.0.0.1", "secret": True, "keep": "always"}]
        page, panel = await open_pair(base + "/login.html", login)
        await start(panel, "Log in", perm="ask")
        t = await until(panel, lambda t: t["ask"] or ended(t))
        await panel.dispatch_event("#tasks .ask [data-act=deny]", "click")
        t2 = await until(panel, ended)
        check("ask me first: using a saved login needs approval first", "Log in on 127.0.0.1" in (t["ask"] or "") and t2["status"] == "stopped" and "login" not in await state(), (t["ask"], t2["status"]))
        await close(page, panel)

        # ---- 5. several tasks at once, each in its own tab
        page, panel = await open_pair(base + "/index.html")
        both = await sw.evaluate("""async b => { const o = {perm: 'bypass', mode: 'fast', timeout: 3, where: 'new'};
            const rs = await Promise.all([E.run('Open ' + b + '/help.html. Read the headings', o), E.run('Open ' + b + '/products.html. Read the table', o), E.run('Click the second Add to cart button', {...o, where: 'here', tabId: ID})]);
            return rs.map(r => [r.status, r.outputs.map(x => x.text).join(' ').slice(0, 300)]); }""".replace("ID", str(tab_of[panel])), base)
        tabs = await sw.evaluate("async () => (await chrome.tabs.query({})).map(t => t.url)")
        check("three tasks run at the same time in three tabs and all finish",
              [x[0] for x in both] == ["done"] * 3 and "Returns" in both[0][1] and "Red Lamp" in both[1][1] and (await state()).get("cart") == ["Red Lamp"]
              and any(u.endswith("help.html") for u in tabs) and any(u.endswith("products.html") for u in tabs), (await state(), await sw.evaluate("() => JSON.stringify(E.tasks[0].log)"), both, tabs))
        cards = await panel.locator("#tasks .task").count()
        check("the panel shows a card for each task", cards == 3, cards)
        if a.shots:
            await panel.set_viewport_size({"width": 400, "height": 1100})
            await panel.screenshot(path=str(Path(a.shots) / "panel_tasks.png"), full_page=True)
        await close(*[p for p in ctx.pages if p is not probe])

        page, panel = await open_pair(base + "/index.html?banner=1")
        r = await run(panel, "Scroll to the bottom. Click the Contact link")
        check("one of two same-named links, out of view and beside a cookie banner, is still clicked", r["status"] == "done" and page.url.endswith("contact.html"), (r["status"], r["why"], page.url))
        r = await run(panel, "Click the Zebra link")
        check("a name that is not on the page is still refused", r["status"] == "failed", (r["status"], r["why"]))
        await close(page, panel)

        page, panel = await open_pair((PAGES / "trusted.html").as_uri())
        r = await run(panel, 'Click Pres me. Type "Ada 1" into Nickname. Tick "Tick me". Hover over Tools. Click Export. Click Inside frame. Type lofi into Search videos and press Enter')
        got = await page.evaluate("() => real")
        check("real input: clicks, keys, ticks, hover menus, frames and Enter all count on a page that ignores scripted events, and a typo is read right",
              r["status"] == "done" and got == {"button": True, "keys": 2, "text": "Ada 1", "tick": True, "menu": True, "frame": True, "search": "lofi"}, (r["status"], r["why"], got))
        r = await run(panel, "Click Runaway")
        check("a button that moves away under the mouse is still pressed, exactly once", r["status"] == "done" and await page.evaluate("() => window.caught") == 1, (r["status"], r["why"], await page.evaluate("() => window.caught")))
        n_tabs = len(ctx.pages)
        r = await run(panel, "Click Open the other page. Read the page title")
        check("a real click on a link that opens a new tab: the task follows it", r["status"] == "done" and len(ctx.pages) == n_tabs + 1 and "Only real" not in r["outputs"][0]["text"], (r["status"], r["why"], r["outputs"]))
        await sw.evaluate("() => { E.set.real = false; }")
        await sw.evaluate("async () => { const t = (await chrome.tabs.query({})).find(t => t.url.includes('trusted.html') && !t.url.includes('sidepanel')); await chrome.tabs.update(t.id, {active: true}); }")
        r = await run(panel, "Click Press me")
        check("with the setting off it works by script, as before", r["status"] == "done" and (await page.evaluate("() => real.fake || 0")) > 0, r["why"])
        await close(*[p for p in ctx.pages if p is not probe])

        page, panel = await open_pair((PAGES / "results.html").as_uri())
        r = await run(panel, "Open the second result", cookies="reject")
        check("a cookie question in the way is answered as chosen, and the second result is opened, not the ad", r["status"] == "done" and page.url.endswith("mug_wash.html") and "Reject all" in json.dumps(r["log"]), (r["status"], r["why"], page.url))
        await close(page, panel)
        page, panel = await open_pair((PAGES / "results.html").as_uri())
        await start(panel, "Open the first result", perm="", interactive=True)
        t = await until(panel, lambda t: t["status"] == "needs-you" or ended(t))
        await panel.dispatch_event("#tasks [data-act=choose] >> nth=1", "click")
        t2 = await until(panel, ended)
        check("without a choice in Settings the person is asked about cookies, then the task goes on", t["status"] == "needs-you" and t2["status"] == "done" and page.url.endswith("mug_history.html"), (t["status"], t2["status"], t2["why"], page.url))
        await close(page, panel)
        page, panel = await open_pair(base + "/index.html")
        await start(panel, "Click Load everything", perm="careful", interactive=True, timeout=1)
        t = await until(panel, lambda t: t["status"] == "needs-you" or ended(t))
        await asyncio.sleep(0.4)  # the panel draws the question a moment later
        opts = await panel.eval_on_selector_all("#tasks [data-act=choose]", "els => els.map(e => e.textContent)")
        await panel.dispatch_event("#tasks [data-act=choose] >> nth=0", "click")
        t2 = await until(panel, ended)
        check("a name that only half fits is not guessed: the closest ones are offered and the chosen one is used", t["status"] == "needs-you" and opts == ["Load more"] and t2["status"] == "done", (t["status"], opts, t2["status"], t2["why"]))
        await close(page, panel)

        page, panel = await open_pair((PAGES / "hidden.html").as_uri())
        r = await run(panel, "Click Pricing. Click Late button. Read the page title")
        check("a button that is not in sight is looked for: pop-up closed, menu opened, scrolled on", r["status"] == "done" and await page.evaluate("() => window.got.join()") == "Pricing,Late button", (r["status"], r["why"], await page.evaluate("() => window.got.join()"), [e.get("text") for e in r["log"] if e["t"] == "step"]))
        await close(page, panel)

        page, panel = await open_pair(base + "/index.html")
        r = await run(panel, "Click Add to cart next to Blue Mug. Click Add to cart next to Red Lamp. Repeat 40 times")
        cart = (await state()).get("cart") or []
        check("repeat: two clicks, 40 rounds, exactly 80 items in order", r["status"] == "done" and cart == ["Blue Mug", "Red Lamp"] * 40, (r["status"], r["why"], len(cart)))
        await close(page, panel)
        page, panel = await open_pair(base + "/products.html")
        r = await run(panel, "Collect all names and prices from all pages")
        rows = await sw.evaluate("() => E.tasks[0].rows")
        csv = await sw.evaluate("() => E.csv(E.tasks[0])")
        check("collect: the rows of a table on every page, as a table to save", r["status"] == "done" and [x["product"] for x in rows] == ["Blue Mug", "Red Lamp", "Green Chair", "Wall Clock", "Travel Bag", "Desk Plant", "Notebook"] and '"Travel Bag";"560 kr"' in csv, (r["status"], r["why"], rows))
        await close(page, panel)

        # ---- 6. paces
        page, panel = await open_pair(base + "/contact.html")
        r = await run(panel, 'Type "Ada" into Name. Tick Subscribe to newsletter', mode="human")
        cur = await page.evaluate("() => !!document.documentElement.querySelector(':scope > div[data-gbx-cursor]')")
        check("human pace: a pointer is drawn on the page and the task takes its time", r["status"] == "done" and cur and r["ms"] > 1200 and (await state()).get("f_name") == "Ada", (r["status"], cur, r["ms"]))
        await close(page, panel)
        page, panel = await open_pair(base + "/contact.html")
        await start(panel, 'Type "Ada" into Name. Tick Subscribe to newsletter. Click Reset', mode="step", perm="careful")
        t = await until(panel, lambda t: t["status"] == "paused" or ended(t))
        mid = await state()
        await panel.dispatch_event("#tasks [data-act=go]", "click")
        await until(panel, lambda t: t["status"] == "paused" or ended(t))
        await panel.dispatch_event("#tasks [data-act=go]", "click")
        t3 = await until(panel, ended)
        check("step pace: one step, then it waits for \u201cNext step\u201d", t["status"] == "paused" and mid.get("f_name") == "Ada" and "f_news" not in mid and t3["status"] == "done" and (await state()).get("reset") is True,
              (t["status"], mid, t3["status"]))
        await close(page, panel)

        # ---- 7. a page that asks for a human is handed back
        page, panel = await open_pair((PAGES / "verify.html").as_uri())
        await start(panel, "Click Continue", perm="careful")
        t = await until(panel, lambda t: t["need"] or ended(t))
        clicked = await page.evaluate("() => window.clicks")
        await page.click("#human")
        await panel.dispatch_event("#tasks [data-act=resume]", "click")
        t2 = await until(panel, ended)
        check("human verification: the agent stops, touches nothing, and goes on after the person has done it",
              "you are human" in (t["need"] or "") and clicked == 0 and t2["status"] == "done" and await page.evaluate("() => window.clicks") == 1, (t["need"], clicked, t2["status"], t2["why"]))
        await close(page, panel)

        # ---- 8. the panel: plan preview, memory form, permission presets, the browser view
        page, panel = await open_pair(base + "/index.html")
        await panel.fill("#cmd", 'Click the Contact link\nType "Ada" into Name')
        await asyncio.sleep(0.6)
        plan = await panel.eval_on_selector_all("#plan li", "els => els.map(e => e.textContent)")
        check("the plan under the box shows each part of what was written", len(plan) == 2 and plan[0].startswith("Click") and plan[1].startswith("Type"), plan)
        await panel.dispatch_event("#run", "click")
        t = await until(panel, ended)
        check("Run carries it out, and the box is empty again", t["status"] == "done" and (await state()).get("f_name") == "Ada" and await panel.input_value("#cmd") == "", (t["status"], t["why"]))
        await panel.dispatch_event(".views [data-view=memory]", "click")
        await panel.fill("#fkey", "password")
        await panel.fill("#fval", "hunter-two")
        await panel.dispatch_event("#addfact button.main", "click")
        need_site = await sw.evaluate("() => E.facts.length")
        await panel.fill("#fsite", "127.0.0.1")
        await panel.dispatch_event("#addfact button.main", "click")
        row = await panel.inner_text("#facts .item")
        check("memory: a secret needs its site, is hidden in the list, and one click forgets it", need_site == 0 and "hunter-two" not in row and "127.0.0.1" in row, (need_site, row))
        await panel.dispatch_event("#facts [data-do=del]", "click")
        for _ in range(40):
            if not await sw.evaluate("() => E.facts.length"):
                break
            await asyncio.sleep(0.05)
        check("memory is empty again after Forget", await sw.evaluate("() => E.facts.length") == 0)
        await panel.dispatch_event(".views [data-view=settings]", "click")
        await panel.dispatch_event("#rail [data-p=bypass]", "click")
        await asyncio.sleep(0.3)
        grid = await sw.evaluate("() => [E.set.perm, Object.values(E.set.grid).every(v => v === 'allow')]")
        check("controls: No limits allows every kind of action", grid == ["bypass", True], grid)
        await panel.dispatch_event("[data-view=browser]", "click")
        await panel.dispatch_event("#scan", "click")
        await asyncio.sleep(0.5)
        seen = await panel.locator("#seen .seen").count()
        tabrows = await panel.locator("#tabs .tab").count()
        check("browser view: the open tabs are listed and the page's controls can be shown", seen > 8 and tabrows >= 3, (seen, tabrows))
        if a.shots:
            for v in ("tasks", "browser", "memory", "settings"):
                await panel.set_viewport_size({"width": 400, "height": 900})
                await panel.dispatch_event(f"[data-view={v}]", "click")
                await panel.screenshot(path=str(Path(a.shots) / f"panel_{v}.png"), full_page=True)
            await panel.set_viewport_size({"width": 1280, "height": 900})
            await panel.screenshot(path=str(Path(a.shots) / "dashboard.png"), full_page=True)
        await close(page, panel)
        await ctx.close()
    srv.shutdown()
    print("all passed" if not fails else f"{fails} failed")
    sys.exit(1 if fails else 0)

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
asyncio.run(main())
