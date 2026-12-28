"""Orders on real websites, one after the other: reading, and pages that were made for practice (web/orders.txt). It leaves your computer, so it wants --yes.

    python tests/run_web.py --yes [part of an address or order ...] [-v]
"""
import asyncio, os, re, sys, time
from pathlib import Path
HERE = Path(__file__).parent; sys.path.insert(0, str(HERE)); os.environ.setdefault("TSETLIN_ARGS", "--lang=en-US")
from playwright.async_api import async_playwright
from rig import Rig

RUN = """async ([text, tabId]) => { E.limits('bypass'); const x = await E.run(text, {tabId, mode: 'fast', timeout: 5});
  return {status: x.status, why: x.why || '', ms: x.ms, tab: E.tasks[0].tabId, out: (x.outputs || []).map(o => o.text).join('\\n'), log: x.log.map(l => [l.time - x.log[0].time, l.t, l.what, l.text, l.label].filter(v => v !== undefined && v !== '').join(' '))}; }"""


async def right(check, page, out):
    for part in [p.strip() for p in re.split(r",\s(?=[=@#!])", check)]:
        no, p = part.startswith("!"), part.lstrip("!")
        if p[0] == "#":
            ok = await page.locator(p[1:]).count() > 0
        else:
            text = out if p[0] == "=" else await page.evaluate("() => document.body.innerText + ' ' + [...document.querySelectorAll('input,textarea')].map(e => e.value).join(' ')")
            ok = re.search(p[1:], text) is not None if p[0] == "=" else p[1:].lower() in text.lower()
        if ok == no:
            return part
    return ""


async def main():
    if "--yes" not in sys.argv:
        print(__doc__); return True
    want, show = [a for a in sys.argv[1:] if not a.startswith("-")], "-v" in sys.argv
    lines = [[p.strip() for p in l.split(" | ")] for l in (HERE / "web/orders.txt").read_text(encoding="utf-8").splitlines() if " | " in l and not l.startswith("#")]
    lines = [l for l in lines if not want or any(w.lower() in (l[0] + " " + l[1]).lower() for w in want)]; good, took = 0, []
    async with async_playwright() as pw:
        for url, order, check in lines:
            for k in range(3):  # Chrome starts the worker of a fresh profile twice now and then
                rig = await Rig(pw).start()
                try:
                    await asyncio.sleep(0.4); await rig.js("() => { E.set.notify = false; E.set.ways = false; }"); break
                except Exception:  # noqa: BLE001
                    await rig.stop()
            miss, x = "the page did not open", {"status": "", "why": "", "ms": 0, "out": "", "log": []}
            try:
                page, tab = await rig.tab(url); await page.wait_for_timeout(1200)
                try:
                    x = await asyncio.wait_for(rig.js(RUN, [order, tab]), 90)
                    await page.wait_for_timeout(600); page = next((p for p in reversed(rig.ctx.pages) if p.url.startswith("http")), page); miss = await right(check, page, x["out"])
                except asyncio.TimeoutError:
                    miss = "no end after 90 s"
            except Exception as e:  # noqa: BLE001  a website that is away is no fault of the agent, but it is said
                miss = miss + " (" + str(e).split("\n")[0][:90] + ")"
            good += not miss; took.append(x["ms"])
            print(("NO  " if miss else "OK  ") + f"{order}  [{url}] {x['ms'] / 1000:.1f} s  -> {x['out'][:160]!r}" + (f"\n      missing: {miss}; {x['status']} {x['why'][:160]}" if miss else ""), flush=True)
            if show:
                print("\n".join("      " + z[:220] for z in x["log"][1:40]))
            await rig.stop()
    took.sort(); print(f"{good} of {len(lines)} done, median {took[len(took) // 2] / 1000:.1f} s"); return good == len(lines)

if __name__ == "__main__":
    os._exit(0 if asyncio.run(main()) else 1)
