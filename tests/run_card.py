"""python tests/run_card.py: surveys that pay, answered by a person in the panel. One press for each choice, and it goes on by itself"""
import asyncio, os, sys
from pathlib import Path
R = Path(__file__).resolve().parent
sys.path.insert(0, str(R))
os.environ.setdefault("TSETLIN_ARGS", '--host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"')  # nothing leaves this computer
from playwright.async_api import async_playwright
from rig import Rig
import surveys


async def one(rig, srv, seed):
    s = srv.create(seed, "held" if seed % 2 else "train")
    page, tab = await rig.tab(f"{srv.base}/s/{s.sid}/0")
    p = await rig.ctx.new_page()
    await p.set_viewport_size({"width": 420, "height": 900})
    await p.goto(f"chrome-extension://{await rig.js('() => chrome.runtime.id')}/panel/panel.html")
    await p.wait_for_timeout(600)
    await rig.js("(tabId) => { E.limits('bypass'); E.facts = []; E.paidHere = async () => true; E.run('Start a survey and answer it until it is finished', {tabId, mode: 'fast', interactive: true}); }", tab)
    cards = pressed = sent = 0
    while cards < 60:
        for _ in range(60):
            await p.wait_for_timeout(100)
            if await rig.js("() => !!(E.tasks[0].choice || E.tasks[0].ended)"):
                break
        if await rig.js("() => !!E.tasks[0].ended"):
            break
        await p.wait_for_timeout(250)
        cards += 1
        await rig.js("() => { globalThis.was_ = E.tasks[0].choice; }")
        by_hand = False
        for f in await p.query_selector_all(".ask [data-field]"):
            b = await f.query_selector_all("[data-pick]")
            if b:
                await b[min(1, len(b) - 1)].click()
                by_hand = by_hand or await f.get_attribute("data-many") is not None
            elif await f.evaluate("e => e.tagName") == "SELECT":
                await f.select_option(index=2)
                by_hand = True
            else:
                await f.fill("3" if await f.get_attribute("type") == "number" else "My own words")
                by_hand = True
            pressed += 1
        if by_hand:  # several choices or words of one's own: the person says when it is ready
            await p.click(".ask [data-act=answers]")
            sent += 1
        for _ in range(40):
            await p.wait_for_timeout(100)
            if await rig.js("() => E.tasks[0].choice !== was_"):
                break
    end = await rig.js("() => [E.tasks[0].status, E.tasks[0].why]")
    await p.close()
    await page.close()
    good = s.done and end[0] == "done"
    print(("OK  " if good else "NO  ") + f"seed {seed}: {len(s.pages)} pages, {cards} cards, {pressed} answers, \"Go on\" pressed {sent} times" + ("" if good else f" | {end}"), flush=True)
    return good


async def main():
    srv, bad = surveys.SurveyServer(), 0
    async with async_playwright() as pw:
        rig = await Rig(pw).start()
        for seed in (7, 12, 31, 44, 58):
            bad += not await one(rig, srv, seed)
        await rig.stop()
    print("all passed" if not bad else f"{bad} failed")
    sys.exit(bad > 0)


asyncio.run(main())
