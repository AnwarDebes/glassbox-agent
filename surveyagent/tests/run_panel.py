"""Side-panel behaviour of 1.4.0, through the real extension:  python tests/run_panel.py [--channel chromium|chrome]

Instructions split into rules and carried out on the page, the log kept across restarts with its stop reasons,
an approval question withdrawn when the page moves on, and the header following the page.
"""
import argparse, asyncio, json, sys, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE))
import surveys  # noqa: E402

EXT, PAGES = str(HERE / "extension"), HERE / "tests" / "pages"
ACTS = "#log .st:not(.runhead):not(.note):not(.end)"
fails = 0


def check(name, ok, detail=""):
    global fails
    fails += not ok
    print(f"{'PASS' if ok else 'FAIL'}  {name}" + ("" if ok else f"\n      {detail}"))


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--channel", default="chromium")
    a = ap.parse_args()
    from playwright.async_api import async_playwright
    async with async_playwright() as pw:
        ctx = await pw.chromium.launch_persistent_context(
            tempfile.mkdtemp(prefix="gbx-panel-"), channel=a.channel, headless=False,
            args=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}",
                  "--disable-features=DisableLoadExtensionCommandLineSwitch", "--headless=new"])
        for _ in range(50):
            if ctx.service_workers:
                break
            await asyncio.sleep(0.2)
        if not ctx.service_workers:
            print("EXTENSION DID NOT LOAD in channel", a.channel)
            await ctx.close()
            sys.exit(2)
        sw = ctx.service_workers[0]
        ext_id = sw.url.split("/")[2]

        async def open_panel(url, instructions="", ask_submit=False):
            page = await ctx.new_page()
            await page.goto(url, wait_until="domcontentloaded")
            tab_id = await sw.evaluate("async u => { const ts = await chrome.tabs.query({}); const t = ts.find(t => t.url === u); return t && t.id; }", page.url)
            panel = await ctx.new_page()
            await panel.goto(f"chrome-extension://{ext_id}/sidepanel.html?tab={tab_id}")
            for k, v in {"gender": "male", "age": "25"}.items():
                await panel.eval_on_selector(f"#p_{k}", "(e, v) => { e.value = v; e.dispatchEvent(new Event('change')); }", v)
            await panel.select_option("#speed", "0")
            await panel.eval_on_selector("#asksubmit", "(e, v) => { e.checked = v; e.dispatchEvent(new Event('change')); }", ask_submit)
            await panel.eval_on_selector("#instructions", "(e, v) => { e.value = v; }", instructions)
            await panel.click("#compile")
            return page, panel

        async def idle(panel, approve=False, limit=40.0):
            for _ in range(int(limit / 0.05)):
                if approve and await panel.evaluate("() => !document.getElementById('pending').hidden"):
                    await panel.click("#approve")
                elif await panel.evaluate("() => document.getElementById('stop').disabled"):
                    return await panel.inner_text("#status")
                await asyncio.sleep(0.05)
            return "TIMEOUT: " + await panel.inner_text("#status")

        async def result(page):
            try:
                return json.loads(await page.inner_text("#result"))
            except Exception:
                return {}

        # 1. instructions become rules, and the rules decide the answers over the respondent profile
        page, panel = await open_panel((PAGES / "norwegian_profile.html").as_uri(),
                                       'For gender, choose Kvinne\nMy age is 31. Be nice to the survey')
        kinds = await panel.eval_on_selector_all("#rulelist li", "els => els.map(e => e.className)")
        check("three sentences give three rules, one of them not understood",
              len(kinds) == 3 and sum("unknown" in k for k in kinds) == 1 and sum("answer" in k for k in kinds) == 2, kinds)
        await panel.click("#run")
        st = await idle(panel)
        r = await result(page)
        check("rules are carried out on the page: Kvinne and 31 on both steps",
              r.get("kjonn") == r.get("kjonn2") == "Kvinne" and str(r.get("alder")) == str(r.get("alder2")) == "31" and st.startswith("Finished"), f"{st} {r}")
        marked = await panel.eval_on_selector_all("#log .st.byrule code", "els => els.map(e => e.innerText)")
        hits = await panel.eval_on_selector_all("#rulelist .hits", "els => els.map(e => e.innerText)")
        check("the log names the rule behind each of those actions, and the rule list counts its uses",
              len(marked) == 4 and all(m.startswith("YOUR RULE: IF question has") for m in marked) and hits[:2] == ["used 2\u00d7", "used 2\u00d7"], f"{marked} {hits}")

        # 2. a rule that is switched off is not used: the profile answers come back
        await page.reload()
        for box in await panel.query_selector_all("#rulelist li.answer input"):
            await box.click()
        acts_before = len(await panel.query_selector_all(ACTS))
        await panel.click("#run")
        st = await idle(panel)
        r = await result(page)
        check("rules switched off: the profile answers (Mann, 25) are given", r.get("kjonn") == r.get("kjonn2") == "Mann" and str(r.get("alder")) == "25", f"{st} {r}")
        # 5. the log keeps the first run when a second one starts, with both stop reasons
        heads = len(await panel.query_selector_all("#log .st.runhead"))
        ends = await panel.eval_on_selector_all("#log .st.end", "els => els.map(e => e.innerText)")
        acts = len(await panel.query_selector_all(ACTS))
        rep = await panel.evaluate("() => { const r = gbxReport(); return {runs: (r.html.match(/<tr class=.run.>/g) || []).length, ends: (r.html.match(/<tr class=.end.>/g) || []).length}; }")
        check("restart keeps the earlier run in the log and in the report, each with its stop reason",
              heads == 2 and len(ends) == 2 and all("Finished" in e for e in ends) and acts > acts_before > 0 and rep == {"runs": 2, "ends": 2},
              f"heads {heads} ends {ends} acts {acts_before}->{acts} report {rep}")
        await panel.close(); await page.close()

        # 3. stop, never and click rules
        page, panel = await open_panel((PAGES / "welcome_neste.html").as_uri(), 'Stop if the page says "Hvor forn\u00f8yd"')
        await panel.click("#run")
        st = await idle(panel)
        check("stop rule ends the run when its words appear", "Your rule stopped the run" in st and not await result(page), st)
        await panel.close(); await page.close()
        page, panel = await open_panel((PAGES / "welcome_neste.html").as_uri(), "Never click Neste")
        await panel.click("#run")
        st = await idle(panel)
        check("never rule keeps the agent off that button", st.startswith("Stopped") and len(await panel.query_selector_all(ACTS)) == 0, st)
        await panel.close(); await page.close()

        # 4. commands: open an address first, then answer what is there
        server = surveys.SurveyServer()
        s = server.create(720001, "held")
        page, panel = await open_panel((PAGES / "welcome_neste.html").as_uri(), f"Go to {server.base}/s/{s.sid}/0, then wait 0.2 seconds")
        for k, v in s.persona.items():
            val = ", ".join(v) if isinstance(v, list) else ("yes" if v is True else "no" if v is False else str(v))
            await panel.eval_on_selector(f"#p_{k}", "(e, v) => { e.value = v; e.dispatchEvent(new Event('change')); }", val)
        await panel.click("#run")
        st = await idle(panel)
        g = s.grade()
        title = await panel.inner_text("#page")
        check("go-to command opens the address and the survey there is answered", g["done"] and st.startswith("Finished"), f"{st} {g}")
        check("the header shows the page the tab is on now", title == await page.title() and "page.html" not in title, title)
        await panel.close(); await page.close()

        # 6. an approval question is withdrawn when the page moves on underneath it
        page, panel = await open_panel((PAGES / "fix_text.html").as_uri(), ask_submit=True)
        await panel.click("#run")
        for _ in range(200):
            if await panel.evaluate("() => !document.getElementById('pending').hidden"):
                break
            await asyncio.sleep(0.05)
        asked = await panel.evaluate("() => !document.getElementById('pending').hidden")
        await page.goto((PAGES / "welcome_raquo.html").as_uri())
        gone = False
        for _ in range(100):
            if await panel.evaluate("() => document.getElementById('pending').hidden"):
                gone = True
                break
            await asyncio.sleep(0.05)
        st = await idle(panel, approve=True)
        notes = await panel.eval_on_selector_all("#log .st.note", "els => els.map(e => e.innerText)")
        title = await panel.inner_text("#page")
        check("approval question appears before submitting, and is withdrawn when the tab goes elsewhere",
              asked and gone and any("withdrawn" in n for n in notes), f"asked {asked} gone {gone} notes {notes}")
        check("the run carries on with the new page, the move is logged, and the header follows",
              st.startswith("Finished") and any("Page changed" in n for n in notes) and title == await page.title(), f"{st} | {title} | {notes}")
        await panel.close(); await page.close()
        await ctx.close()
    print("all passed" if not fails else f"{fails} failed")
    sys.exit(1 if fails else 0)

asyncio.run(main())
