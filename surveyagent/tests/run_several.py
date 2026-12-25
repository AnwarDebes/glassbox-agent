"""python tests/run_several.py [part of a line ...] [-v]: one of several ("the cheapest", "the oldest", "the second")
A line of its own can be given as "<hash>|<order>|<what must be in window.did, joined by ;>"."""
import asyncio, os, sys
from pathlib import Path
R = Path(__file__).resolve().parent
sys.path.insert(0, str(R))
os.environ.setdefault("TSETLIN_ARGS", '--host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"')  # nothing leaves this computer
from playwright.async_api import async_playwright
from rig import Rig, serve

RUN = """async ([text, tabId]) => { E.limits('bypass'); E.set.ways = false; const x = await E.run(text, {tabId, mode: 'fast', timeout: 3});
  return {status: x.status, why: x.why, ms: x.ms, check: x.check, log: x.log.map(l => [l.time - x.log[0].time, l.t, l.what, l.text, l.label, l.rule ? '<' + l.rule + '>' : ''].filter(v => v !== undefined && v !== '').join(' '))}; }"""
ALL = """shop|Put the cheapest mug in the cart|cart Red mug
shop|Add the most expensive lamp to the cart|cart Reading lamp
shop|Add the highest rated mug to my cart|cart Tall mug
shop|Save the most popular lamp for later|save Clip lamp
shop|Add the second cheapest mug to the cart|cart Blue mug
people|Put the cheapest mug in the cart|cart Red mug
mail|Delete the oldest message|delete Budget 2026
mail|Archive the latest message from Maria|archive Contract draft
mail|Open the oldest message from Tom|open Parking spot
mail|Archive the first two messages|archive Lunch on Friday?;archive Contract draft
mail|Delete the last message|delete Budget 2026
mail|Open the third message|open Parking spot
shop|Delete the oldest message|delete Budget 2026
bills|Delete the oldest invoice|delete INV-103
bills|Open the invoice with the highest amount|open INV-103
bills|Send a reminder for the largest invoice from Birch|remind INV-105
bills|Open the newest invoice|open INV-104
bills|Open the second invoice|open INV-102
people|Block the contact with the most messages|block Jon Berg
people|Call the last contact|call Kari Moe
shop|Send a reminder for the oldest invoice from Acme|remind INV-103"""


async def main():
    V = "-v" in sys.argv
    A = [a for a in sys.argv[1:] if a != "-v"]
    L = [x for x in ALL.split("\n") if not A or any(a.lower() in x.lower() for a in A)] or A
    srv, base = serve(R / "pages")
    bad = 0
    async with async_playwright() as pw:
        rig = await Rig(pw).start()
        for line in L:
            h, order, want = line.split("|")
            page, tab = await rig.tab(f"{base}/several.html#{h}")
            await page.wait_for_timeout(150)
            try:
                x = await asyncio.wait_for(rig.js(RUN, [order, tab]), 40)
            except Exception as e:
                x = {"status": "no end", "why": repr(e)[:90], "ms": 0, "check": "", "log": []}
                await rig.js("() => E.tasks.forEach(t => t.ended || E.stop(t))")
            did = ";".join(await page.evaluate("() => window.did || [location.href]"))
            ok = did == want and x["status"] == "done"
            bad += not ok
            print(("OK  " if ok else "NO  ") + f"{x['ms']} ms {h}: {order} -> {did}" + ("" if ok else f"   wanted {want} | {x['status']}: {str(x['why'])[:140]}") + (f" | check {x['check']}" if x.get("check") else ""), flush=True)
            if V or not ok:
                for z in x["log"][:26 if V else 14]:
                    print("        ", z[:200])
            await page.close()
        await rig.stop()
    srv.shutdown()
    print(f"{len(L) - bad} of {len(L)}")

asyncio.run(main())
