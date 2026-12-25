"""Endurance: one request, thousands of actions, on a catalogue that misbehaves.

    python bench/run_long.py --pages 100 --per 25 [--brain nn]

The local shop has --pages x --per products, each on a page of its own. Some pages fail at first and work later, a few are gone
for good, some are slow, some show a pop-up, a list page fails twice, and a cookie question lies over the first page. Part of
the way through, the background worker that runs the agent is killed; nobody presses anything, it has to come back by itself.
The agent gets one sentence: "for each product on all pages, open it and read the price". Every note is checked.
"""
import argparse, asyncio, http.server, json, random, re, sys, tempfile, threading, time
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE / "bench"))
from neural import with_networks  # noqa: E402
EXT = str(HERE / "extension")
ap = argparse.ArgumentParser()
ap.add_argument("--pages", type=int, default=6)
ap.add_argument("--per", type=int, default=10)
ap.add_argument("--log", action="store_true")
ap.add_argument("--brain", default="tm")
ap.add_argument("--limit", type=int, default=3600, help="seconds")
a = ap.parse_args()
R = random.Random(11)
N = a.pages * a.per
PRICE = {i: R.randrange(10, 9000) for i in range(1, N + 1)}
GONE = set(R.sample(range(1, N + 1), max(1, N // 250)))
FLAKY = {i: 1 for i in R.sample([i for i in PRICE if i not in GONE], max(1, N // 40))}
SLOW, POP = set(R.sample(range(1, N + 1), max(1, N // 60))), set(R.sample(range(1, N + 1), max(1, N // 30)))
BADLIST, hits = {max(2, a.pages // 2): 2}, {}


class Shop(http.server.BaseHTTPRequestHandler):
    def log_message(self, *x):
        pass

    def page(self, body, code=200, title="Shop"):
        b = f"<!doctype html><html lang=en><head><meta charset=utf-8><title>{title}</title></head><body>{body}</body></html>".encode()
        self.send_response(code)
        self.send_header("content-type", "text/html; charset=utf-8")
        self.send_header("content-length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        m = re.match(r"/item/(\d+)", self.path)
        if m:
            i = int(m[1])
            hits[i] = hits.get(i, 0) + 1
            if i in GONE:
                return self.page("<h1>404 Not found</h1>", 404, "Not found")
            if FLAKY.get(i, 0) > 0:
                FLAKY[i] -= 1
                return self.page("<h1>503 Service unavailable</h1>", 503, "Error")
            if i in SLOW:
                time.sleep(1.2)
            pop = '<div role=dialog style="position:fixed;inset:40px;background:#fff"><p>Join our club!</p><button onclick="this.parentNode.remove()">No thanks</button></div>' if i in POP else ""
            return self.page(f"<nav><a href=/list?page=1>All products</a></nav><main><h1>Product {i}</h1><p class=price>{PRICE[i]:,} kr</p><p>Good thing number {i}.</p></main>{pop}".replace(",", " "), title=f"Product {i}")
        m = re.match(r"/list\?page=(\d+)", self.path)
        if m:
            k = int(m[1])
            if BADLIST.get(k, 0) > 0:
                BADLIST[k] -= 1
                return self.page("", 500, "Error")
            rows = "".join(f"<li><h3><a href=/item/{i}>Product {i}</a></h3></li>" for i in range((k - 1) * a.per + 1, k * a.per + 1))
            nxt = f'<a href="/list?page={k + 1}">Next</a>' if k < a.pages else ""
            ask = '<div id=cookie role=dialog style="position:fixed;inset:30px;background:#eee"><p>We use cookies.</p><button onclick="document.cookie=\'c=1\';this.parentNode.remove()">Accept all</button><button onclick="document.cookie=\'c=1\';this.parentNode.remove()">Reject all</button></div>' if "c=1" not in (self.headers.get("cookie") or "") else ""
            return self.page(f"<h1>Products, page {k}</h1><main><ul>{rows}</ul></main>{nxt}{ask}", title=f"Products {k}")
        self.page("<h1>404 Not found</h1>", 404)


async def main():
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Shop)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{srv.server_address[1]}"
    from playwright.async_api import async_playwright
    ext = with_networks(EXT) if a.brain == "nn" else EXT
    async with async_playwright() as pw:
        ctx = await pw.chromium.launch_persistent_context(tempfile.mkdtemp(prefix="gbx-long-"), channel="chromium", headless=False,
            args=[f"--disable-extensions-except={ext}", f"--load-extension={ext}", "--headless=new"])
        while not ctx.service_workers:
            await asyncio.sleep(0.2)
        sw = ctx.service_workers[0]
        eid = sw.url.split("/")[2]
        page = ctx.pages[0]
        await page.goto(base + "/list?page=1")
        tid = await sw.evaluate("async u => (await chrome.tabs.query({})).find(t => t.url === u).id", page.url)

        look = "() => { const t = E.tasks[0]; if (!t) return {status: 'none', why: '', count: 0, notes: 0, chosen: 0, page: 0}; const s = t.steps[0]; return {status: t.status, why: t.why, count: t.count, notes: s.st ? s.st.notes.length : 0, chosen: s.st ? s.st.actions : 0, page: s.st ? s.st.page : 0, log: t.log.length}; }"

        async def ask(what, arg=None):  # the worker may be on its way back up
            nonlocal sw
            for _ in range(200):
                try:
                    if ctx.service_workers:
                        sw = ctx.service_workers[-1]
                        return await sw.evaluate(what, arg)
                except Exception:  # noqa: BLE001
                    pass
                await asyncio.sleep(0.05)
            raise RuntimeError("the background worker did not come back")
        t0, crashed, killed_at, last = time.time(), False, 0, 0
        await sw.evaluate("([q, b, id]) => { E.set.notify = false; E.run(q, {tabId: id, perm: 'bypass', mode: 'fast', cookies: 'reject', brain: b}); }", ["for each product on all pages, open it and read the price", a.brain, tid])
        cdp = await ctx.browser.new_browser_cdp_session() if ctx.browser else await ctx.new_cdp_session(page)
        while time.time() - t0 < a.limit:
            await asyncio.sleep(0.5)
            s = await ask(look)
            if s["status"] in ("done", "failed", "stopped"):
                break
            if not crashed and s["notes"] > N * 0.4:  # the background worker is killed in the middle of it, as a crash or the browser would; nobody presses anything
                crashed, killed_at = True, s["notes"]
                for t in (await cdp.send("Target.getTargets"))["targetInfos"]:
                    if t["type"] == "service_worker" and eid in t["url"]:
                        await cdp.send("Target.closeTarget", {"targetId": t["targetId"]})
            if s["count"] - last >= 500:
                last = s["count"]
                print(f"  {time.time() - t0:5.0f} s  {s['count']} actions, {s['notes']} notes, page {s['page']}", flush=True)
        took = time.time() - t0
        s = await ask(look)
        if a.log:
            for e in await ask("() => E.tasks[0].log.map(e => [e.t, e.text || e.what + ' ' + e.label, e.facts || ''])"):
                print("   ", *[str(x)[:150] for x in e])
        d = await ask("() => { const t = E.tasks[0], st = t.steps[0].st; return {notes: st.notes, skipped: st.skipped, rows: (t.rows || []).length, taken: t.taken || 0}; }")
        await ctx.close()
    srv.shutdown()
    got = {}
    for n in d["notes"]:
        got.setdefault(int(n["href"].rsplit("/", 1)[1]), []).append(n)
    skipped = {int(x["href"].rsplit("/", 1)[1]) for x in d["skipped"]}
    want = set(PRICE) - GONE
    res = {"products": N, "gone_for_good": len(GONE), "failed_at_first": max(1, N // 40), "brain": a.brain, "status": s["status"], "why": s["why"], "actions": s["count"], "decisions": s["chosen"], "minutes": round(took / 60, 1),
           "killed_and_continued_at_note": killed_at, "times_taken_up_again": d["taken"], "noted": len(got), "missing": len(want - set(got)), "twice": sum(len(v) > 1 for v in got.values()), "wrong_price": sum(v[0]["price"] != PRICE[k] for k, v in got.items()),
           "skipped_rightly": len(skipped & GONE), "skipped_wrongly": len(skipped - GONE), "rows_in_table": d["rows"]}
    res["perfect"] = s["status"] == "done" and not (res["missing"] or res["twice"] or res["wrong_price"] or res["skipped_wrongly"])
    print(json.dumps(res))
    if N >= 1000:
        f = HERE / "bench" / "results" / "endurance.json"
        old = json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
        old[a.brain] = res
        f.write_text(json.dumps(old, indent=1), encoding="utf-8")
    sys.exit(0 if res["perfect"] else 1)


sys.stdout.reconfigure(encoding="utf-8", errors="replace")
asyncio.run(main())
