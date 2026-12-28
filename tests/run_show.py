"""Learning by being shown once, and from the agent's own work: python tests/run_show.py [part of a name ...] [-v]
A person (the test's real mouse and keyboard) does a task on the little app of tests/world; the agent has to do it again, with other values, in the same way.
"""
import asyncio, os, re, sys, time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from playwright.async_api import async_playwright  # noqa: E402
os.environ.setdefault("TSETLIN_ARGS", '--host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"')  # nothing leaves this computer
from rig import HERE, Checks, Rig, serve  # noqa: E402

V = "-v" in sys.argv
ONLY = [a for a in sys.argv[1:] if a != "-v"]
RUN = """async ([text, tabId, o]) => { const x = await E.run(text, {tabId, mode: 'fast', timeout: 3, ...(o || {})}); return {status: x.status, why: x.why, ms: x.ms, log: x.log.map(l => [l.time - x.log[0].time, l.t, l.what, l.text, l.label, l.rule && '<' + l.rule + '>'].filter(v => v !== undefined && v !== '').join(' '))}; }"""
STATE = "() => window.state"


async def main():
    srv, base = serve(HERE / "tests" / "world")
    t = Checks()
    async with async_playwright() as pw:
        rig = await Rig(pw).start()
        await rig.js("() => E.limits('bypass')")

        async def app(lang="en"):
            page, tab = await rig.tab(f"{base}/app.html?lang={lang}")
            await page.wait_for_timeout(300)
            return page, tab

        async def run(text, tab, **o):
            r = await rig.js(RUN, [text, tab, o])
            if V:
                print(f"   {text}  [{r['ms']} ms] {r['status']}: {r['why']}")
                for z in r["log"]:
                    print("      ", z[:170])
            return r

        async def ways():
            return await rig.js("() => E.ways.map(w => ({id: w.id, name: w.name, by: w.by, used: w.used, steps: w.steps.map(gbxStepSay)}))")

        want = lambda name: not ONLY or any(o in name for o in ONLY)

        if want("shown"):
            page, tab = await app()
            await rig.js("id => API.showStart(id)", tab)
            await page.get_by_text("New contact", exact=False).first.click()
            for name, value in (("first", "Jon"), ("last", "Berg"), ("phone", "5551234")):
                await page.locator(f"[name={name}]").click()
                await page.keyboard.type(value)
            await page.get_by_role("button", name="Save").click()
            await page.wait_for_timeout(250)
            seen = await rig.js("() => E.part && E.show.steps.map(gbxStepSay)")
            t("every step was seen", len(seen) == 5 and "Jon" in seen[1] and "5551234" in seen[3], str(seen))
            await rig.js("() => API.showDone('Add the contact Jon Berg with the phone number 5551234')")
            t("it is kept", any(w["by"] == "you" for w in await ways()), str(await ways()))
            await page.close()
            page, tab = await app()
            r = await run("Add the contact Kari Moe with the phone number 5559876", tab)
            s = await page.evaluate(STATE)
            t("the same with another person", r["status"] == "done" and any(p.get("first") == "Kari" and p.get("last") == "Moe" and p.get("phone") == "5559876" for p in s["people"]) and any("showed me" in z for z in r["log"]), str(s["people"]) + str(r["log"][-6:]))
            t("nobody else was added", not any(p.get("first") == "Jon" for p in s["people"]), str(s["people"]))
            await page.close()

        if want("password"):
            page, tab = await app()
            await page.evaluate("() => { const p = document.createElement('input'); p.type = 'password'; p.setAttribute('aria-label', 'Password'); document.body.prepend(p); }")
            await rig.js("id => API.showStart(id)", tab)
            await page.locator("input[type=password]").click()
            await page.keyboard.type("harbour-7701")
            await page.get_by_role("link", name="Shop").or_(page.get_by_role("button", name="Shop")).first.click()
            await page.wait_for_timeout(200)
            kept = await rig.js("async () => JSON.stringify([E.show, await chrome.storage.session.get('show')])")
            t("a password is never written down", "harbour" not in kept and "my password" in str(await rig.js("() => E.show.steps.map(gbxStepSay)")), kept)
            await rig.js("() => API.showStop()")
            t("cancelled means nothing is kept", await rig.js("() => !E.show"))
            await page.close()

        if want("own"):
            await rig.js("() => { E.ways = []; }")
            page, tab = await app()
            a = await run("Add the event 'Dentist' on 14 March at 15:30", tab)
            w = await ways()
            t("its own way is kept", len(w) == 1 and w[0]["by"] == "me", str(w))
            await page.close()
            page, tab = await app()
            b = await run("Add the event 'Yoga' on 3 April at 9:15", tab)
            s = await page.evaluate(STATE)
            t("the next one goes the same way", b["status"] == "done" and any("done this before" in z for z in b["log"]) and len(s["events"]) == 1 and "Yoga" in str(s["events"]) and "04-03" in str(s["events"]) and "09:15" in str(s["events"]), str(s["events"]) + str(b["log"]))
            t("and faster", b["ms"] <= a["ms"], f"{a['ms']} ms, then {b['ms']} ms")
            await page.close()

        if want("moved"):
            await rig.js("() => { E.ways = []; }")
            page, tab = await app()
            await run("Turn off email notifications", tab)
            await page.close()
            page, tab = await app()
            await rig.js("() => { const w = E.ways[0]; if (w) w.steps.forEach(s => { if (/off|on/.test(s.do)) { s.label = 'Mail alerts'; s.k = 'switch|mail alerts|'; } }); }")
            r = await run("Turn off email notifications", tab)
            s = await page.evaluate(STATE)
            t("a page that has changed is thought about anew", r["status"] == "done" and s["mail"] is False and any("think for myself" in z for z in r["log"]), str(r["log"]))
            await page.close()

        if want("foreign"):
            await rig.js("() => { E.ways = []; }")
            page, tab = await app("de")
            await run("F\u00fcge die blaue Tasse zum Warenkorb hinzu", tab)
            await run("Schalte den dunklen Modus ein", tab)
            w = await ways()
            t("a way is kept in the words of the page", any("Einstellungen" in " ".join(x["steps"]) for x in w), str(w))
            await page.close()
            page, tab = await app("de")
            r = await run("Schalte den dunklen Modus ein", tab)
            s = await page.evaluate(STATE)
            t("and walked there", r["status"] == "done" and s["dark"] is True and any("done this before" in z for z in r["log"]), str(r["log"]))
            await page.close()

        if want("open"):
            await rig.js("() => { E.ways = []; }")
            page, tab = await app()
            await run("Put the cheapest mug in the cart", tab)
            t("what depends on the day is not kept", not await ways(), str(await ways()))
            await page.close()
        await rig.stop()
    srv.shutdown()
    return t.end()

if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
