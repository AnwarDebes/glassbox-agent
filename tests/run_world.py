"""One small app and the same eight orders in 29 languages (tests/world/words.txt): page and order are in the same language.
What counts is what the app holds afterwards, and that nothing else was changed.

    python tests/run_world.py [language ...] [-v]        TSETLIN_EXT=<folder> tests another copy of the extension
"""
import asyncio, os, statistics, sys, time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from playwright.async_api import async_playwright  # noqa: E402
os.environ.setdefault("TSETLIN_ARGS", '--host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"')  # nothing leaves this computer
from rig import HERE, Checks, Rig, serve  # noqa: E402

RUN = """async ([text, tabId]) => { E.limits('bypass'); const x = await E.run(text, {tabId, mode: 'fast', timeout: 3});
  return {status: x.status, why: x.why, log: x.log.map(l => [l.time - x.log[0].time, l.t, l.what, l.text, l.label].filter(v => v !== undefined && v !== '').join(' '))}; }"""
NAMES = ["mail off", "display name", "delete Maria", "add Jon", "blue mug", "dentist", "dark on", "favourite"]


def right(k, s, order):
    """Is the wish fulfilled, and is everything else as it was?"""
    people = [p["first"] + " " + p["last"] for p in s["people"]]
    first = ["Anna Keller", "Maria Silva", "Peter Novak", "Lucas Meyer", "Sofia Rossi", "Emma Olsen"]
    want = {"mail": k != 0, "push": True, "dark": k == 6, "receipts": True, "name": "Ada Lund" if k == 1 else "Sam Weber", "zone": "UTC", "cart": ["mugBlue"] if k == 4 else []}
    if any(s[f] != v for f, v in want.items()) or [p["first"] for p in s["people"] if p["fav"]] != (["Peter"] if k == 7 else []):
        return False
    if people != [p for p in first if k != 2 or p != "Maria Silva"] + (["Jon Berg"] if k == 3 else []) or (k == 3 and s["people"][-1]["phone"].replace(" ", "") != "5551234"):
        return False
    title = order.replace("\u300c", "'").replace("\u300d", "'").split("'")
    return len(s["events"]) == (k == 5) and (k != 5 or (s["events"][0]["title"] == title[-2] and s["events"][0]["date"][5:] == "03-14" and s["events"][0]["time"] == "15:30"))


async def main():
    show, some = "-v" in sys.argv, [a for a in sys.argv[1:] if a != "-v"]
    lines = (HERE / "tests" / "world" / "words.txt").read_text(encoding="utf-8").splitlines()
    orders = {x[:2]: [o.strip() for o in x[5:].split(" | ")] for x in lines if x[3:4] == ">"}
    ok, times, (srv, base) = Checks(), [], serve(HERE / "tests" / "world")
    async with async_playwright() as pw:
        rig = await Rig(pw).start()
        for lang, list_ in orders.items():
            if some and lang not in some:
                continue
            for k, order in enumerate(list_):
                page, tab = await rig.tab(f"{base}/app.html?lang={lang}")
                await page.wait_for_selector("main h1")
                await rig.js("() => { E.tasks = []; E.facts = []; }")
                t0 = time.time()
                try:
                    x = await asyncio.wait_for(rig.js(RUN, [order, tab]), 40)
                except Exception as e:
                    x = {"status": "no end", "why": repr(e)[:160], "log": await rig.js("() => E.tasks[0] ? E.tasks[0].log.map(l => [l.t, l.what, l.text, l.label].filter(Boolean).join(' ')) : []")}
                    await rig.js("() => E.tasks.forEach(t => t.ended || E.stop(t))")
                ms, state = time.time() - t0, await page.evaluate("() => window.state")
                good = right(k, state, order)
                times.append(ms)
                ok(f"{lang} {NAMES[k]} ({ms:.1f} s)", good, f"{x['status']}: {x['why']} | {order}")
                if show and not good:
                    print("\n".join("      " + str(z)[:170] for z in x["log"][:40]))
                await page.close()
        await rig.stop()
    srv.shutdown()
    print(f"median {statistics.median(times):.1f} s")
    return ok.end()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
