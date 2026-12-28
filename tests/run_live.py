"""Everyday requests on real websites, through the real extension:   python tests/run_live.py --yes [--only text] [--headed]

It leaves your computer: real search engines and shops are asked. So it only runs with --yes.

Public pages only, nothing is submitted, no accounts. Sites change and may show a cookie or robot question, so a
failure here is something to look at, not always a fault of the agent; those runs end as "needs you" and are shown so.
"""
import argparse, asyncio, re, sys, tempfile, time, urllib.request
from pathlib import Path

EXT = str(Path(__file__).resolve().parent.parent / "extension")
# (what the person writes, start page, check on (address, what was read, page title))
def newest():
    """The newest full-length MrBeast video by YouTube's own feed, to check the agent against."""
    feed = urllib.request.urlopen("https://www.youtube.com/feeds/videos.xml?channel_id=UCX6OQ3DkcsbYNE6H8uQQuVA", timeout=15).read().decode("utf-8")
    return re.search(r'href="https://www\.youtube\.com/watch\?v=([\w-]+)"', feed)[1]


NEWEST = newest() if "--yes" in sys.argv else ""
T = [
    ("find the latest video from mrbeast", "https://example.com", lambda u, o, t: "v=" + NEWEST in u),
    ("navigate to youtube and find the latest youtube video to mester beast", "https://example.com", lambda u, o, t: "v=" + NEWEST in u),
    ("play despacito on youtube, then pause the video", "https://example.com", lambda u, o, t: "v=kJQP7kiw5Fk" in u),
    ("search youtube for lofi music and click the second video", "https://example.com", lambda u, o, t: "youtube.com/watch" in u),
    ("open the nasa channel\nclick Videos", "https://example.com", lambda u, o, t: re.search(r"youtube\.com/@?nasa[^/]*/videos", u, re.I)),
    ("go to wikipedia and search for norway\nsummarize this page", "https://example.com", lambda u, o, t: "wikipedia.org/wiki/Norway" in u and "Norway" in o and len(o) > 200),
    ("open wikipedia page about trondheim. read the page title", "https://example.com", lambda u, o, t: o.strip().startswith("Trondheim")),
    ("what is the capital of norway", "https://example.com", lambda u, o, t: "oslo" in o.lower()),
    ("book me a flight to london", "https://example.com", lambda u, o, t: not re.search(r"google\.[a-z.]+/(search|sorry)|bing\.com/search|example\.com|consent\.", u)),
    ("i am in the mood for some jazz", "https://example.com", lambda u, o, t: "youtube.com/watch" in u),
    ("i forgot when world war two ended", "https://example.com", lambda u, o, t: "1945" in o),
    ("search for tsetlin machine and open the first result", "https://example.com", lambda u, o, t: not re.search(r"google\.|duckduckgo|bing\.", u) and "example.com" not in u),
    ("go to github and search for tsetlin machine", "https://example.com", lambda u, o, t: "github.com/search" in u and "tsetlin" in u.lower()),
    ("go to finn.no and search for sofa", "https://example.com", lambda u, o, t: "finn.no" in u and "sofa" in u.lower()),
    ("click Random article\nread the page title", "https://en.wikipedia.org/wiki/Main_Page", lambda u, o, t: "/wiki/" in u and "Main_Page" not in u),
    ("click History of Oslo", "https://en.wikipedia.org/wiki/Oslo", lambda u, o, t: "History" in u or "Oslo#" in u or "Timeline" in u),
    ("open a new tab and go to vg.no. read the headings", "https://example.com", lambda u, o, t: "vg.no" in u and len(o) > 100),
    ("go to duckduckgo.com and search for tsetlin machine and open the first result", "https://example.com", lambda u, o, t: "duckduckgo" not in u and "example.com" not in u),
    # ---- advanced: several sites, several tabs, notes, one step using what another found
    ("compare the price of airpods pro on elkjop, power and prisjakt", "https://example.com", lambda u, o, t: sum(x in o for x in ("elkjop.no\n\u2022 ", "power.no\n\u2022 ", "prisjakt.no\n\u2022 ")) >= 2 and "Lowest:" in o),
    ("find the cheapest airpods pro", "https://example.com", lambda u, o, t: "Lowest:" in o and "eksel" not in o and re.search(r"(elkjop|power|prisjakt)\.no/.{12,}", u)),
    ("research tsetlin machines from 3 sources", "https://example.com", lambda u, o, t: re.search(r"from [23] sources", o) and "/Tsetlin_machine" in o and "Restricted" not in o.split("Skipped")[0]),
    ("research the northern lights from 4 sources", "https://example.com", lambda u, o, t: "from 4 sources" in o and o.count("http") >= 4),
    ("what is the capital of norway, then search wikipedia for it, then read the page title", "https://example.com", lambda u, o, t: "Oslo" in o.split("\n")[-1]),
    ("go through the first 5 books on every page and read the availability", "https://books.toscrape.com", lambda u, o, t: "5 noted" in o and o.lower().count("in stock") >= 5),
    ("collect all titles and prices from all pages", "https://books.toscrape.com/catalogue/category/books/mystery_3/index.html", lambda u, o, t: "32 noted on 2 pages" in o),
    ("open news.ycombinator.com\nclick new", "https://example.com", lambda u, o, t: "newest" in u),
]


async def worker(pw, tasks, headed, out, shot="", cookies="reject"):
    ctx = await pw.chromium.launch_persistent_context(tempfile.mkdtemp(prefix="gbx-live-"), channel="chromium", headless=False, viewport={"width": 1280, "height": 850}, locale="en-US",
        args=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}", "--mute-audio", "--lang=en-US"] + ([] if headed else ["--headless=new"]))
    while not ctx.service_workers:
        await asyncio.sleep(0.2)
    sw = ctx.service_workers[0]
    eid = sw.url.split("/")[2]
    while tasks:
        i, (text, start, check) = tasks.pop(0)
        page = await ctx.new_page()
        t0 = time.time()
        try:
            await page.goto(start, wait_until="domcontentloaded")
            tid = await sw.evaluate("async u => (await chrome.tabs.query({})).filter(t => t.url === u).pop().id", page.url)
            async with ctx.expect_page() as w:
                await sw.evaluate("u => chrome.windows.create({url: u, focused: false})", f"chrome-extension://{eid}/panel/panel.html?tab={tid}")
            panel = await w.value
            while not await panel.evaluate("() => globalThis.gbxReady === true"):
                await asyncio.sleep(0.05)
            await sw.evaluate("id => chrome.tabs.update(id, {active: true})", tid)
            try:
                r = await asyncio.wait_for(sw.evaluate("([t, c, id]) => { E.tasks = E.tasks.filter(x => !x.ended); return E.run(t, {tabId: id, perm: 'bypass', mode: 'fast', cookies: c}); }", [text, cookies, tid]), 150)
            except asyncio.TimeoutError:
                r = await sw.evaluate("() => { const t = E.tasks[0], r = {status: t.need ? 'needs you' : 'too slow', why: t.need || t.status, outputs: t.outputs, log: t.log}; E.stop(t); return r; }")
            tab = await sw.evaluate("async id => { const t = await chrome.tabs.get(id); return {url: t.url, title: t.title}; }", await sw.evaluate("() => E.tasks[0].tabId"))
            read = "\n".join(str(o.get("text", "")) for o in r["outputs"])
            ok = r["status"] == "done" and bool(check(tab["url"], read, tab["title"] or ""))
            out[i] = (ok, r["status"], text, r["why"], tab["url"], read, [(e["t"], e.get("what", ""), e.get("label") or e.get("text") or "", e.get("by", ""), e.get("note", ""), f"{(e['time'] - r['log'][0]['time']) / 1000:.1f} s") for e in r["log"]], time.time() - t0)
        except Exception as e:  # noqa: BLE001
            out[i] = (False, "error", text, str(e)[:200], "", "", [], time.time() - t0)
        if shot:
            await page.screenshot(path=f"{shot}/live{i}.png", timeout=8000)
        for p in ctx.pages[1:]:
            await p.close()
    await ctx.close()


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    ap.add_argument("--cookies", default="reject", choices=["reject", "accept"])
    ap.add_argument("--rounds", type=int, default=1, help="repeat everything, to see how steady it is")
    ap.add_argument("--headed", action="store_true")
    ap.add_argument("--shot", default="", help="save a picture of the last page of each task here")
    ap.add_argument("--yes", action="store_true", help="yes, visit real websites (reading only)")
    a = ap.parse_args()
    if not a.yes:
        print("This visits real websites (reading only). Start it with --yes if that is what you want.")
        return
    from playwright.async_api import async_playwright
    tasks = [(i + 1000 * k, t) for k in range(a.rounds) for i, t in enumerate(T) if a.only.lower() in t[0].lower()]
    out = {}
    async with async_playwright() as pw:
        await asyncio.gather(*[worker(pw, tasks, a.headed, out, a.shot, a.cookies) for _ in range(min(3, len(tasks)))])
    for i in sorted(out):
        ok, status, text, why, url, read, log, s = out[i]
        print(f"{'PASS' if ok else 'ASKS' if status == 'needs you' else 'FAIL'}  {text!r}  {s:.0f} s  {url[:110]}")
        if not ok or a.only:
            print("      ", status, "|", why[:200], "| read:", read[:900 if a.only else 160].replace("\n", " / "))
            for e in log:
                print("         ", *[str(x)[:90] for x in e])
    asked = sum(o[1] == "needs you" for o in out.values())
    print(f"{sum(o[0] for o in out.values())} of {len(out)} done, {asked} stopped to ask the person (cookie or robot question)")


sys.stdout.reconfigure(encoding="utf-8", errors="replace")
asyncio.run(main())
