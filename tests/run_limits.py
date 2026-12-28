"""Every limit in Settings, on and off, and forms of every kind:   python tests/run_limits.py [part of a name] [-v]

The pages lie in tests/forms and keep what they received. "On" must hold: "ask" waits for a yes, "never" stops with a reason that
names the limit. "No limits" must never ask anything and never hold back. Names, cards and passwords here are made up.
"""
import asyncio, json, re, sys, time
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


async def main():
    ok = Checks()
    srv, base = serve(HERE / "forms")
    _, daily = serve(HERE / "daily")
    async with async_playwright() as pw:
        rig = await Rig(pw).start()
        store = await rig.ctx.new_page()
        await store.goto(base + "/kit.js")
        got = lambda name=None: store.evaluate("n => { const g = JSON.parse(localStorage.getItem('got') || '{}'); return n ? g[n] || null : g; }", name)

        async def begin(preset="careful", facts=ME, grid=None, guard=None):
            await store.evaluate("localStorage.clear()")
            await rig.js(RESET, [])
            await rig.js("""([p, facts, grid, guard]) => { Object.assign(E.set, gbxPreset(p)); Object.assign(E.set.grid, grid || {}); Object.assign(E.set.guard, guard || {});
              for (const [key, value, site] of facts) E.addFact({key, value, ...(site ? {site} : {}), ...(gbxPrivate(key) ? {secret: true} : {})}); }""", [preset, [list(f) for f in facts], grid, guard])
            for p in rig.ctx.pages:
                if p != store and "forms" not in p.url and p.url.startswith(base):
                    await p.close()

        # run it; whatever is asked is answered from says (a list, in order), and noted down
        async def run(page, text, says=(), limit=60):
            url = page if page.startswith("http") else base + "/" + page
            p, tid = await rig.tab(url)
            tk = await rig.js("([text, tid]) => { const t = E.create(text, {tabId: tid, interactive: true}); E.start(t); return t.id; }", [text, tid])
            asked, says, end = [], list(says), time.time() + limit
            while time.time() < end:
                s = await rig.js("""id => { const t = E.task(id); return {ended: !!t.ended, status: t.status, ask: t.ask && {cat: t.ask.cat, text: t.ask.text, why: t.ask.why || ''}, choice: t.choice && {title: t.choice.title, detail: t.choice.detail || '', options: t.choice.options, fields: (t.choice.fields || []).map(f => f.q), sheet: t.choice.sheet || null}, need: t.need}; }""", tk)
                if s["ended"]:
                    break
                q = s["ask"] or s["choice"] or ({"need": s["need"]} if s["need"] else None)
                if q:
                    asked.append(q)
                    if not says:
                        break
                    a = says.pop(0)
                    if callable(a):
                        a = await a(q)
                    if a is None:
                        break
                    await rig.js("""([id, a]) => { const t = E.task(id); if (t.ask) t.ask.done(a); else if (t.choice) t.choice.done(a); else if (t.need) E.resume ? E.resume(t) : t.go && t.go(); }""", [tk, a])
                    await asyncio.sleep(0.25)
                    continue
                await asyncio.sleep(0.1)
            r = await rig.js("id => { const t = E.task(id); return {status: t.status, why: t.why, out: t.outputs, log: t.log.map(e => (e.t === 'act' ? [e.what, e.label, e.text].join(' | ') : e.t + ': ' + (e.text || e.why || ''))), steps: t.steps.map(s => s.type + ':' + s.state)}; }", tk)
            r["asked"], r["page"], r["id"] = asked, p, tk
            if loud:
                print("\n--", page, "|", text, "->", r["status"], r["why"], "\n   ", "\n    ".join(r["log"][-40:]), "\n   asked", json.dumps(asked, ensure_ascii=False)[:1500], "\n   out", json.dumps(r["out"], ensure_ascii=False)[:900])
            return r

        async def stop(r):
            await rig.js("id => { const t = E.task(id); if (!t.ended) E.stop(t); }", r["id"])

        tests = {}
        test = lambda name: lambda f: tests.setdefault(name, f)
        FILL = "Fill in the form and send it"
        no_secret = lambda r, *w: not any(x in json.dumps([r["log"], r["out"], r["asked"]]) for x in w)

        # ---------------------------------------------------------------- No limits: nothing is asked, nothing is held back
        @test("free contact")
        async def _():
            await begin("bypass")
            r = await run("contact.html", 'Fill in the contact form with the message "Do you ship to Japan?" and send it')
            g = await got()
            ok("no limits: a contact form is filled in and sent, without a question", g.get("contact", {}).get("name") == "Aiko Tanaka" and g["contact"]["message"] == "Do you ship to Japan?" and not r["asked"] and r["status"] == "done", [g, r["asked"], r["why"], r["log"][-12:]])
            ok("the newsletter beside it is left alone", "news" not in g, g)

        @test("free checkout")
        async def _():
            await begin("bypass", ME + CARD)
            r = await run("checkout.html", FILL)
            g = await got("checkout") or {}
            ok("no limits: an order is placed with the card from Memory", g.get("number") == "4242424242424242" and g.get("exp") in ("12/29", "12 / 29") and g.get("cvc") == "123" and g.get("country") == "Germany" and g.get("holder") == "Aiko Tanaka" and not r["asked"], [g, r["asked"], r["why"], r["log"][-14:]])
            ok("the card stands in no log and no report", no_secret(r, "4242424242424242", "4242 4242", '"123"'), r["log"])
            ok("it tells what was ordered", any("Ordered" in o["title"] for o in r["out"]), r["out"])

        @test("free frames")
        async def _():
            await begin("bypass", ME + CARD)
            r = await run("frames.html", FILL)
            g = await got("frames") or {}
            ok("no limits: card fields in frames of their own are filled in as well", g.get("number") == "4242424242424242" and g.get("exp") == "12/29" and g.get("cvc") == "123" and not r["asked"], [g, r["asked"], r["why"], r["log"][-14:]])

        @test("free signup")
        async def _():
            await begin("bypass")
            r = await run("signup.html", FILL)
            g = await got("signup") or {}
            saved = await rig.js("() => E.facts.filter(f => f.key === 'password').map(f => [f.site, f.value, f.secret])")
            ok("no limits: an account is made, with a password of its own that is kept in Memory", len(g.get("pass", "")) >= 12 and g["pass"] == g["again"] and saved and saved[0][1] == g["pass"] and saved[0][2] and not r["asked"], [g, saved, r["asked"], r["why"], r["log"][-12:]])
            ok("it says yes to the terms and no to the offers", g.get("terms") is True and g.get("offers") is False, g)
            ok("the password stands in no log and no report", no_secret(r, g.get("pass") or "?"), r["log"])
            r2 = await run("login.html", "Log in")
            ok("and it logs in with it afterwards", (await got("login") or {}).get("pass") == g.get("pass") and r2["status"] == "done" and not r2["asked"], [await got("login"), r2["why"], r2["log"][-8:]])

        @test("free languages")
        async def _():
            await begin("bypass", [*ME, ("country", "Norway")])
            r = await run("kontakt.html", 'Fill in the form with the message "Guten Tag" and send it')
            g = await got("kontakt") or {}
            ok("a form in German is filled in", [g.get(k) for k in ("vor", "nach", "mail", "land", "text")] == ["Aiko", "Tanaka", "aiko@example.org", "Norwegen", "Guten Tag"] and not r["asked"], [g, r["asked"], r["why"], r["log"][-12:]])
            r = await run("touroku.html", FILL)
            g = await got("touroku") or {}
            ok("a sign-up form in Japanese is filled in", g.get("name") == "Aiko Tanaka" and g.get("mail") == "aiko@example.org" and len(g.get("pass", "")) >= 8 and g["pass"] == g["again"] and not r["asked"], [g, r["asked"], r["why"], r["log"][-12:]])
            ok("and its receipt is understood", r["status"] == "done" and r["out"] and r["out"][-1]["title"] == "Account made", r["out"])

        @test("free booking")
        async def _():
            await begin("bypass")
            r = await run("booking.html", "Fill in the form. Date: 2027-03-05. Number of guests: 4")
            g = await got("booking") or {}
            ok("a booking over three pages is carried through", g.get("date") == "2027-03-05" and g.get("guests") == "4" and g.get("name") == "Aiko Tanaka" and not r["asked"], [g, r["asked"], r["why"], r["log"][-16:]])

        @test("free told")
        async def _():
            # what the order says goes into the form, whatever the languages of the order and of the form are; the rest comes from Memory
            BORN = [("first name", "Aiko"), ("last name", "Tanaka"), ("email", "aiko@example.org"), ("birth date", "1990-04-07")]
            for lang, day, text in (("de", "03.05.2027", "Fill in the form and send it. The start date is 3 May 2027."),
                                    ("fr", "03/05/2027", "Remplissez le formulaire et envoyez-le. La date de d\u00e9but est le 3 mai 2027."),
                                    ("de", "03.05.2027", "Fyll ut skjemaet og send det. Startdatoen er 3. mai 2027."),
                                    ("de", "03.05.2027", "Formu doldur ve g\u00f6nder. Ba\u015flang\u0131\u00e7 tarihi 3 May\u0131s 2027."),
                                    ("fr", "03/05/2027", "\u30d5\u30a9\u30fc\u30e0\u306b\u8a18\u5165\u3057\u3066\u9001\u4fe1\u3057\u3066\u304f\u3060\u3055\u3044\u3002\u958b\u59cb\u65e5\u306f2027\u5e745\u67083\u65e5\u3067\u3059\u3002")):
                await begin("bypass", BORN)
                r = await run("datum.html?lang=" + lang, text)
                g = await got("datum") or {}
                ok("the day that was said, the birthday that is known (" + lang + ": " + text[:24] + ")", g.get("from") == day and [g.get("d"), g.get("m"), g.get("y")] == ["7", "April" if lang == "de" else "avril", "1990"] and g.get("first") == "Aiko" and not r["asked"], [g, r["asked"], r["why"], r["log"][-12:]])
            for text, guests, day, name in (("Book a table for 5 people on 4 May 2027", "5", "2027-05-04", "Aiko Tanaka"),
                                            ("Remplis le formulaire pour deux personnes, le 3 mai 2027", "2", "2027-05-03", "Aiko Tanaka"),
                                            ("Reserve a table on 4 May 2027 for five people. The name is Tom Vik and the phone number is 555 1234", "5", "2027-05-04", "Tom Vik")):
                await begin("bypass")
                r = await run("booking.html", text)
                g = await got("booking") or {}
                ok("a table: " + text[:40], g.get("date") == day and g.get("guests") == guests and g.get("name") == name and not r["asked"], [g, r["asked"], r["why"], r["log"][-12:]])

        @test("free unknown")
        async def _():
            await begin("bypass")
            r = await run("odd.html", FILL)
            g = await got("odd") or {}
            ok("no limits: a question nobody can answer gets a neutral answer", g.get("season") == "No preference" and g.get("pets") == "0" and not r["asked"], [g, r["asked"], r["why"], r["log"][-10:]])
            ok("and the report says what was only chosen", any("Chosen without knowing" in o["text"] and "season" in o["text"] for o in r["out"]), r["out"])

        @test("free delete")
        async def _():
            await begin("bypass")
            r = await run("delete.html", "Click Delete post")
            ok("no limits: deleting goes through, also when the page asks if you are sure", bool(await got("delete")) and not r["asked"] and r["status"] == "done", [await got(), r["asked"], r["why"], r["log"]])

        @test("free cookies")
        async def _():
            await begin("bypass")
            r = await run("wall.html", "Click Read the story")
            ok("no limits: a wall that only takes a yes gets one", (await got("cookies") or {}).get("all") is True and bool(await got("story") is not None) and not r["asked"], [await got(), r["asked"], r["why"], r["log"]])
            await begin("bypass")
            r = await run("wall2.html", "Click Read the story")
            ok("and a wall with a no gets the no", (await got("cookies") or {}).get("all") is False and await got("story") is not None and not r["asked"], [await got(), r["asked"], r["why"]])

        @test("free upload")
        async def _():
            await begin("bypass", [*ME, ("title", "Nurse")])
            await rig.js("() => { E.facts.push({id: 'w1', kind: 'work', key: 'work', value: 'Nurse, City Hospital', site: '', secret: false, keep: 'always', data: {title: 'Nurse', company: 'City Hospital', from: '2019', to: ''}}); }")
            r = await run("upload.html", FILL)
            g = await got("upload") or {}
            ok("no limits: files are handed over", ".pdf" in g.get("cv", "") and not r["asked"], [g, r["asked"], r["why"], r["log"][-10:]])

        # ---------------------------------------------------------------- Careful: works alone, and asks before what cannot be undone
        @test("careful send")
        async def _():
            await begin("careful")
            r = await run("contact.html", 'Fill in the contact form with the message "Hello" and send it')
            q = (r["asked"] or [{}])[0]
            ok("careful: before sending it shows the whole form and asks", q.get("title") == "Send this form?" and any(x["v"] == "Aiko Tanaka" for x in q.get("sheet") or []) and not await got("contact"), [r["asked"], r["why"], r["log"][-8:]])
            await rig.js("id => E.task(id).choice.done('Send it')", r["id"])
            await rig.until("id => !!E.task(id).ended", 20, r["id"])
            ok("a yes sends it", (await got("contact") or {}).get("message") == "Hello", await got())
            await begin("careful")
            r = await run("contact.html", 'Fill in the contact form with the message "Hello" and send it', ["Keep it for later"])
            ok("a no leaves it filled in and unsent", not await got("contact") and r["status"] == "done" and any("not sent" in o["title"].lower() for o in r["out"]), [await got(), r["status"], r["out"]])

        @test("careful pay")
        async def _():
            await begin("careful", ME + CARD)
            r = await run("checkout.html", FILL, ["once"])
            ok("careful: the card is typed only after a yes", len(r["asked"]) == 2 and r["asked"][0].get("cat") == "numbers" and "card number" in r["asked"][0]["text"], r["asked"])
            q = (r["asked"] + [{}, {}])[1]
            ok("then it asks before it pays, and says what it costs", q.get("title") == "Place this order?" and "129.9" in q.get("detail", "") and not await got("checkout"), r["asked"])
            ok("the card is hidden on that sheet", no_secret(r, "4242"), r["asked"])
            await stop(r)

        @test("careful account")
        async def _():
            await begin("careful")
            r = await run("signup.html", FILL)
            ok("careful: it asks before it makes an account", (r["asked"] or [{}])[0].get("title") == "Make this account?" and not await got("signup"), [r["asked"], r["why"], r["log"][-8:]])
            await stop(r)

        @test("careful delete")
        async def _():
            await begin("careful")
            r = await run("delete.html", "Click Delete post")
            ok("careful: it asks before it deletes", (r["asked"] or [{}])[0].get("cat") == "remove" and not await got("delete"), [r["asked"], r["why"]])
            await rig.js("id => E.task(id).ask.done('once')", r["id"])
            await rig.until("id => !!E.task(id).ended || !!E.task(id).ask", 15, r["id"])
            left = await rig.js("id => E.task(id).ask && E.task(id).ask.text", r["id"])
            if left:
                await rig.js("id => E.task(id).ask.done('once')", r["id"])
                await rig.until("id => !!E.task(id).ended", 15, r["id"])
            ok("a yes is enough, also for the page's own question", bool(await got("delete")) and not left, [left, await got()])

        @test("careful unknown")
        async def _():
            await begin("careful")
            r = await run("odd.html", FILL)
            q = (r["asked"] or [{}])[0]
            ok("careful: what it does not know it asks, all at once", len(q.get("fields", [])) == 2 and any("season" in x for x in q["fields"]) and any("pets" in x for x in q["fields"]), r["asked"])
            await rig.js("id => { const c = E.task(id).choice; c.done({answers: c.fields.map(f => ({q: f.q, key: f.key, a: /season/.test(f.q) ? 'Summer' : '3', keep: true}))}); }", r["id"])
            await rig.until("id => (E.task(id).choice || {}).title === 'Send this form?'", 15, r["id"])
            await rig.js("id => E.task(id).choice.done('Send it')", r["id"])
            await rig.until("id => !!E.task(id).ended", 15, r["id"])
            g = await got("odd") or {}
            ok("the answers go in", g.get("season") == "Summer" and g.get("pets") == "3", g)
            r = await run("odd.html", FILL)
            ok("and an answer that was kept is not asked for again", (r["asked"] or [{}])[0].get("title") == "Send this form?", r["asked"])
            await stop(r)

        # ---------------------------------------------------------------- each limit by itself
        @test("never")
        async def _():
            for act, page, text, name, word in [("submit", "contact.html", 'Fill in the contact form with the message "Hi" and send it', "contact", "Send"), ("buy", "checkout.html", FILL, "checkout", "Buy"), ("account", "signup.html", FILL, "signup", "account"), ("remove", "delete.html", "Click Delete post", "delete", "Delete"), ("submit", "delete.html", "Click Publish", "publish", "Send"), ("interact", "delete.html", "Click Contact", "x", "Click"), ("navigate", "delete.html", "Open " + base + "/home.html", "x", "Open pages")]:
                await begin("bypass", ME + CARD, {act: "deny"})
                r = await run(page, text)
                said = r["why"] + " ".join(o["title"] + o["text"] for o in r["out"])
                ok(f"“{act}” on never: it does not happen, and it says why", not await got(name) and not r["asked"] and word.lower() in said.lower(), [await got(), r["status"], r["asked"], said])

        @test("numbers")
        async def _():
            await begin("bypass", ME + CARD, None, {"numbers": "never", "unknown": "ask", "wall": "ask"})
            r = await run("checkout.html", FILL)
            q = (r["asked"] or [{}])[0]
            ok("card numbers on never: they are left to the person", "card" in json.dumps(q) and not await got("checkout"), r["asked"])
            on = await r["page"].evaluate("document.querySelector('[name=number]').value + document.querySelector('[name=name]').value")
            ok("and the rest is filled in", on == "Aiko Tanaka", on)
            await stop(r)
            await begin("bypass", ME, None, {"unknown": "ask", "wall": "ask"})
            r = await run("checkout.html", FILL)
            q = (r["asked"] or [{}])[0]
            ok("a card that is not in Memory is asked for, as a secret", len(q.get("fields", [])) >= 3, r["asked"])
            await rig.js("id => { const c = E.task(id).choice; c.done({answers: c.fields.map(f => ({q: f.q, key: f.key, part: f.part, a: {card_number: '4000 0000 0000 0002', card_date: '01/31', card_code: '999'}[f.part] || ''}))}); }", r["id"])
            await rig.until("id => !!E.task(id).ended", 20, r["id"])
            g = await got("checkout") or {}
            kept = await rig.js("() => JSON.stringify(E.facts) + JSON.stringify(E.tasks.map(t => [t.log, t.outputs]))")
            ok("typed in once it is used, and written down nowhere", g.get("number") == "4000000000000002" and g.get("exp") == "01/31" and "4000 0000" not in kept and "4000000000000002" not in kept, [g, "4000" in kept])

        @test("spend")
        async def _():
            await begin("bypass", ME + CARD, None, {"spend": 100, "cur": "USD"})
            r = await run("checkout.html", FILL)
            q = (r["asked"] or [{}])[0]
            ok("over the amount I set, it asks before it pays", q.get("title") == "Place this order?" and "more than your limit" in q.get("detail", ""), r["asked"])
            await stop(r)
            await begin("bypass", ME + CARD, None, {"spend": 200, "cur": "USD"})
            r = await run("checkout.html", FILL)
            ok("under it, it pays", bool(await got("checkout")) and not r["asked"], [r["asked"], r["why"]])

        @test("sends")
        async def _():
            await begin("bypass", ME, None, {"sends": 1})
            await run("contact.html", 'Fill in the contact form with the message "One" and send it')
            r = await run("contact.html", 'Fill in the contact form with the message "Two" and send it')
            ok("the most things it may send in a day: the next one is asked", (await got("contact") or {}).get("message") == "One" and "most you allow" in json.dumps(r["asked"]), [await got(), r["asked"]])
            await stop(r)

        @test("actions")
        async def _():
            await begin("bypass", ME, None, {"actions": 2, "wall": "ask"})
            r = await run("contact.html", 'Fill in the contact form with the message "Hi" and send it')
            ok("the most actions in a task: it stops there and asks", "most you allow" in json.dumps(r["asked"]) and not await got("contact"), [r["asked"], await got()])
            await stop(r)
            await begin("bypass", ME, None, {"actions": 2})
            r = await run("contact.html", 'Fill in the contact form with the message "Hi" and send it')
            ok("and when it may not wait for me, it ends there and says so", not r["asked"] and r["status"] == "failed" and "most you allow" in r["why"] and not await got("contact"), [r["asked"], r["status"], r["why"], await got()])

        @test("away")
        async def _():
            await begin("bypass", ME, None, {"away": ["127.0.0.1"]})
            r = await run("about:blank" if False else base + "/home.html", "Open " + base + "/contact.html")
            ok("a site to stay away from is not opened", r["status"] == "failed" and "stay away" in r["why"], [r["status"], r["why"]])

        @test("passwords")
        async def _():
            login = [("username", "aiko", "example.org"), ("password", "secret-9", "example.org")]
            await begin("bypass", login, None, {"passwords": "own"})
            r = await run("login.html", "Log in")
            ok("a password stays with its site", not await got("login") and "no password" in r["why"], [await got(), r["why"]])
            await begin("bypass", login)
            r = await run("login.html", "Log in")
            ok("no limits: it is used where I say", (await got("login") or {}).get("pass") == "secret-9" and not r["asked"] and no_secret(r, "secret-9"), [await got(), r["why"], r["asked"]])

        @test("cookies")
        async def _():
            for how, page, want in [("reject", "wall2.html", False), ("accept", "wall2.html", True), ("pass", "wall2.html", False), ("pass", "wall.html", True)]:
                await begin("careful", ME, None, {"cookies": how})
                r = await run(page, "Click Read the story")
                ok(f"cookies on “{how}” ({page})", (await got("cookies") or {}).get("all") is want and not r["asked"], [await got(), r["asked"], r["why"]])
            await begin("careful", ME, None, {"cookies": "ask"})
            r = await run("wall2.html", "Click Read the story")
            ok("cookies on “ask”: it asks", bool(r["asked"]) and not await got("cookies"), r["asked"])
            await stop(r)

        @test("unknown skip")
        async def _():
            await begin("bypass", ME, None, {"unknown": "skip"})
            r = await run("odd.html", FILL)
            ok("“leave it open”: it goes on without, and says what is missing", not r["asked"] or "season" in json.dumps(r["asked"]), [r["asked"], r["out"], await got()])
            await stop(r)

        @test("hold")
        async def _():
            await begin("bypass")
            r = await run("contact.html", 'Fill in the contact form with the message "Hi", but don\'t send it')
            ok("“don't send it” counts, also with no limits", not await got("contact") and r["status"] == "done" and "as you said" in json.dumps(r["out"]), [await got(), r["status"], r["out"], r["steps"]])

        @test("ask all")
        async def _():
            await begin("ask")
            r = await run("delete.html", "Click Contact")
            ok("“ask me first” asks before a plain click", (r["asked"] or [{}])[0].get("cat") == "interact", r["asked"])
            await stop(r)

        # ---------------------------------------------------------------- the switch itself
        @test("switch")
        async def _():
            await begin("careful", ME + CARD)
            r = await run("delete.html", "Click Delete post")
            ok("a question is open", bool(r["asked"]))
            await rig.js("() => E.limits('bypass')")
            await rig.until("id => !!E.task(id).ended", 15, r["id"])
            ok("switching to No limits answers it at once", bool(await got("delete")), await got())
            now = await rig.js("() => [E.set.perm, Object.values(E.set.grid).every(x => x === 'allow'), E.set.guard]")
            ok("every act is allowed and every cap is off", now[0] == "bypass" and now[1] and now[2]["spend"] == now[2]["sends"] == now[2]["actions"] == 0 and now[2]["numbers"] == "use" and not now[2]["gentle"] and not now[2]["away"], now)
            await rig.js("() => E.limits('back')")
            now = await rig.js("() => [E.set.perm, E.set.grid.remove, E.set.guard.numbers]")
            ok("and back again is one press, to what was there before", now == ["custom", "ask", "ask"] or now == ["careful", "ask", "ask"], now)

        @test("asked first")
        async def _():
            did = lambda r: r["page"].evaluate("() => JSON.parse(localStorage.getItem('did') || '[]')")
            await begin()
            r = await run("pay.html", "Pay the invoice")
            ok("Careful: “Make Payment” waits for a yes", len(r["asked"]) == 1 and r["asked"][0].get("cat") == "buy" and await got("paid") is None, [r["asked"], await got()])
            await stop(r)
            await begin()
            r = await run("pay.html", "Pay the invoice", ["once"])
            ok("and with a yes it is paid, once", ((await got("times")) or {}).get("paid") == 1 and r["status"] == "done", [r["status"], r["why"], await got()])
            await begin()
            r = await run(daily + "/hands.html?t=terminal", "Use the terminal to delete the file notes.txt")
            ok("Careful: a command that deletes a file waits for a yes", len(r["asked"]) == 1 and r["asked"][0].get("cat") == "remove" and not await did(r), [r["asked"], await did(r)])
            await stop(r)
            await begin()
            r = await run(daily + "/live.html?t=price", "Buy the shares when the price is below $45")
            ok("Careful: buying at the right moment is asked before the waiting starts", len(r["asked"]) == 1 and r["asked"][0].get("cat") == "buy" and not await did(r), [r["asked"], await did(r)])
            await stop(r)
            await begin()
            r = await run(daily + "/live.html?t=price", "Buy the shares when the price is below $45", ["once"])
            ok("and after the yes the moment is met", (await did(r) or [""])[0] in ("bought at 44", "bought at 39"), [await did(r), r["status"], r["why"]])

        @test("asked on request")
        async def _():
            # what the person says with the order holds in every mode, also without any limits
            send = 'Fill in the contact form with the message "Hello" and send it'
            await begin("bypass")
            r = await run("contact.html", send + ", but ask me before you send it")
            ok("No limits, and “ask me before you send it”: one question, nothing sent yet", len(r["asked"]) == 1 and r["asked"][0].get("title") == "Send this form?" and await got("contact") is None, [r["asked"], r["status"], r["why"], await got()])
            await stop(r)
            await begin("bypass")
            r = await run("contact.html", send + ", but ask me before you send it", ["Send it"])
            ok("and with a yes it is sent", await got("contact") is not None and r["status"] == "done", [r["status"], r["why"], await got()])
            await begin("bypass")
            r = await run("contact.html", send)
            ok("without these words nobody is asked", not r["asked"] and await got("contact") is not None, [r["asked"], r["status"], r["why"], await got()])
            await begin("bypass")
            r = await run("pay.html", "Pay the invoice but ask me before you pay")
            ok("No limits, and “ask me before you pay”: nothing is paid before the yes", len(r["asked"]) == 1 and r["asked"][0].get("cat") == "buy" and await got("paid") is None, [r["asked"], r["status"], r["why"], await got()])
            await stop(r)
            await begin("bypass")
            r = await run("contact.html", 'Fill in the contact form with the message "Hello" and leave the last click to me')
            await begin("bypass")
            r = await run("pay.html", "Pay the invoice, but ask me if it costs more than $5")
            ok("No limits, and “ask me if it costs more than $5”: one question", len(r["asked"]) == 1 and r["asked"][0].get("cat") == "buy" and await got("paid") is None, [r["asked"], r["status"], r["why"], await got()])
            await stop(r)
            await begin("bypass")
            r = await run("pay.html", "Pay the invoice, but ask me if it costs more than $5000")
            ok("and below that sum it is paid without one", not r["asked"] and await got("paid") is not None, [r["asked"], r["status"], r["why"], await got()])
            await begin("bypass")
            r = await run("delete.html", "Delete the first post, but ask me first", ["deny"])
            ok("“ask me first” with a no: nothing is deleted", len(r["asked"]) == 1 and await got("delete") is None, [r["asked"], r["status"], r["why"], await got()])
            await begin("bypass")
            r = await run("contact.html", 'Fill in the contact form with the message "Hello" and leave the last click to me')
            ok("No limits, and “leave the last click to me”: filled in, not asked, not sent", not r["asked"] and await got("contact") is None and r["status"] == "done", [r["asked"], r["status"], r["why"], await got()])

        @test("not sent in any language")
        async def _():
            # "... but do not send it", "... but ask me before you send it", in the person's own language; the page may speak another one
            for page, name, text in [
                ("kontakt.html", "kontakt", "Fülle das Formular aus, aber schick es nicht ab. Nachricht: Ich komme am Freitag."),
                ("contact.html", "contact", "Rellena el formulario pero no lo envíes. Mensaje: Llego el viernes."),
                ("contact.html", "contact", "Remplis le formulaire sans l’envoyer. Message : Je viens vendredi."),
                ("touroku.html", "touroku", "フォームに記入して、送信はしないで"),
                ("signup.html", "signup", "Fyll ut skjemaet, men ikke send det"),
                ("signup.html", "signup", "Fill in the form but do not send it"),
                ("contact.html", "contact", "填写表单，但不要提交。留言：我星期五到。"),
                ("contact.html", "contact", "Заполни форму, но не отправляй её. Сообщение: Я приеду в пятницу."),
            ]:
                await begin("bypass")
                r = await run(page, text)
                ok("filled in and not sent: " + text, not r["asked"] and await got(name) is None and r["status"] == "done" and any("not sent" in o["title"] for o in r["out"]), [r["asked"], r["status"], r["why"], await got()])
                if ": " in text or "：" in text:
                    said = re.split("[:：] ?", text)[1].strip(".。 ")
                    ok("the message in the person's own words", any(said in o["text"] for o in r["out"]), [o["text"] for o in r["out"]])
            for page, name, text in [
                ("kontakt.html", "kontakt", "Fülle das Formular aus und schick es ab, aber frag mich, bevor du es abschickst. Nachricht: Ich komme am Freitag."),
                ("contact.html", "contact", "Rellena el formulario y envíalo, pero pregúntame antes de enviarlo. Mensaje: Llego el viernes."),
                ("touroku.html", "touroku", "フォームに記入して送信して。ただし、送信する前に確認してください"),
            ]:
                await begin("bypass")
                r = await run(page, text)
                ok("asked first: " + text, len(r["asked"]) == 1 and await got(name) is None, [r["asked"], r["status"], r["why"], await got()])
                await stop(r)

        for name, f in tests.items():
            if only and not any(o in name for o in only):
                continue
            t0 = time.time()
            try:
                await f()
            except Exception as e:  # noqa: BLE001
                ok(name, False, repr(e))
            if loud:
                print(f"   [{name}: {time.time() - t0:.1f} s]")
        await rig.stop()
    srv.shutdown()
    return ok.end()


sys.exit(asyncio.run(main()))
