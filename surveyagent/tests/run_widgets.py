"""Check the controls that plain practice surveys do not have, on test_widgets.html.

    python tests/run_widgets.py [--headed]

The page is one address with five steps and the same "Next" button on each. It holds date, time, month and number
fields, a date asked for in a plain box, a required tick-box question nobody's profile matches, star ratings drawn
as pictures, a table with a whole star scale in each cell, and two drop-downs built from boxes and script.
Every check prints PASS or FAIL; the exit code is 1 when any check fails.
"""
import asyncio, datetime, json, re, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
CORE = "\n;".join((HERE / "extension" / "core" / f).read_text(encoding="utf-8")
                  for f in ("model.js", "bring.js", "page.js", "features.js", "tm.js", "step.js"))
PERSONA = {"age": 30, "gender": "male", "country": "Norway", "employment": "full", "education": "bachelor",
           "children": False, "car": True, "household": 2, "interests": ["music"], "devices": ["laptop"],
           "disposition": "pos", "zip": "0150", "city": "Oslo", "name": "Alex", "email": "test.user@example.com"}


async def main():
    from playwright.async_api import async_playwright
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless="--headed" not in sys.argv)
        page = await browser.new_page()
        await page.goto((HERE / "test_widgets.html").as_uri())
        await page.evaluate(CORE)
        first = await page.evaluate("gbxObserve()")
        memory, log, why, reason = {}, [], "step limit", ""
        for _ in range(120):
            r = await page.evaluate("([p, m]) => gbxStep(p, m, {})", [PERSONA, memory])
            if r.get("done"):
                why, reason = r.get("why", ""), r.get("reason", "")
                break
            memory[r["key"]] = memory.get(r["key"], 0) + 1
            log.append(r["entry"])
            await page.wait_for_timeout(40)
        for i, e in enumerate(log, 1):
            print(f"[{i:2d}] {e['what']:9s} {e['kind']:8s} Q='{e['question'][:44]}' -> '{(e['label'] if e['what'] in ('click', 'open list') else e['text'])[:40]}'"
                  + (f"  [{e['guard'][:60]}]" if e.get("guard") else ""))
        print("ended:", reason, "|", why)
        res = json.loads(await page.inner_text("#result")) if await page.query_selector("#result") else {}
        one = lambda k: (res.get(k) or [""])[0]
        today = datetime.date.today()
        checks = [
            ("no error is seen on a clean page (class 'theme-overrides' is not an error mark)", first["error"] is False),
            ("the run ends as completed on the thank-you page", reason == "completed"),
            ("date field holds a valid date", bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}", one("visit")))),
            ("time field holds a valid time", bool(re.fullmatch(r"\d{2}:\d{2}", one("arrive")))),
            ("number field is inside 1 to 8", one("guests").isdigit() and 1 <= int(one("guests")) <= 8),
            ("date in a plain box follows its dd/mm/yyyy hint", one("booked") == today.strftime("%d/%m/%Y")),
            ("required tick-box question has 1 to 3 ticks", 1 <= len(res.get("feat", [])) <= 3),
            ("star rating drawn as pictures is answered", one("stars") in list("12345")),
            ("every cell of the star table is answered", all(one(k) in list("12345") for k in ("g_food", "g_service", "g_price"))),
            ("drop-down made from an input holds a choice", one("region") in ("North", "South", "East", "West")),
            ("drop-down made from a button holds a choice", one("contact") in ("E-mail", "Phone", "Letter")),
            ("no drop-down was opened twice", sum(e["what"] == "open list" for e in log) == 2),
            ("Next was never pressed on a page that was not ready", res.get("_nextPresses") == 5),
        ]
        bad = 0
        for name, ok in checks:
            print(("PASS  " if ok else "FAIL  ") + name)
            bad += not ok
        print(f"{len(checks) - bad}/{len(checks)} checks passed; answers: {json.dumps(res)}")
        await browser.close()
        sys.exit(1 if bad else 0)

asyncio.run(main())
