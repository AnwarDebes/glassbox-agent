"""python tests/run_rounds.py [part of a name ...] [-v]: one survey page after page to its end, and one survey after another, each finished tab closed"""
import asyncio, json, os, sys
from pathlib import Path
R = Path(__file__).resolve().parent
sys.path.insert(0, str(R))
os.environ.setdefault("TSETLIN_ARGS", '--host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"')  # nothing leaves this computer
from playwright.async_api import async_playwright
from rig import Rig, serve

RUN = """async ([text, tabId, limits, answer]) => { E.limits(limits); E.set.ways = false; E.briefly = 1200; globalThis.asked_ = []; const watch = setInterval(() => { const t = E.tasks[0]; if (t && t.choice && t.choice.fields) { asked_.push(...t.choice.fields.map(f => f.q)); const c = t.choice; if (answer) E.choose ? 0 : 0; if (answer) c.done({answers: c.fields.map(f => ({q: f.q, key: f.key, a: (f.options || [])[1] || 'My own words', keep: false}))}); } else if (t && t.ask) { asked_.push('ASK ' + (t.ask.text || t.ask.cat || '')); t.ask.done('once'); } }, 200);
  const x = await E.run(text, {tabId, mode: 'fast', timeout: 3, interactive: true}); clearInterval(watch);
  return {status: x.status, why: x.why, ms: x.ms, check: x.check, asked: asked_, out: (x.outputs || []).map(o => o.title + ' ' + o.text).join('\\n'), log: x.log.map(l => [l.time - x.log[0].time, l.t, l.what, l.text, l.label].filter(v => v !== undefined && v !== '').join(' '))}; }"""
# name | page | order | surveys that must be done, in this order | limits | anything special
ALL = """one page after another|rounds_s.html?i=0&k=one|continue|0|bypass|
one page after another, careful|rounds_s.html?i=0&k=one|continue|0|careful|
goes on by itself|rounds_s.html?i=1&k=one|keep going|1|bypass|
slow pages|rounds_s.html?i=2&k=one|continue the survey|2|bypass|
slow pages, careful|rounds_s.html?i=2&k=one|continue until the survey is finished|2|careful|
all on one page|rounds_s.html?i=4&k=one|answer this and continue|4|bypass|
the user's own words|rounds.html#links|Keep doing surveys one after one. When a survey finishes, go to the next one and close the tab of the old survey and so on.|0 1 2 4|bypass|
links, careful|rounds.html#links|keep doing surveys|0 1 2 4|careful|
only two|rounds.html#links|do two surveys|0 1|bypass|
buttons that look the same|rounds.html#buttons|do all the surveys|0 1 2|bypass|
in the same tab|rounds.html#same|answer the surveys one after another|0 1 2|bypass|
one button for the next one|rounds.html#dash|keep doing surveys until there are no more|0 1 2|bypass|
the end leads to the next one|rounds_s.html?i=0&k=chain|keep doing surveys one after another|0 1 2|bypass|
started inside a survey|rounds.html#links|keep doing surveys|0 1 2 4|bypass|inside
one wants an e-mail address nobody has told: left open, on with the next|rounds.html#mail|keep doing surveys|0|careful|mail
the same without limits|rounds.html#mail|keep doing surveys|0|bypass|mail
in a shop nothing is bought by it|rounds.html#shop|continue||bypass|shop
in a shop nothing is bought by it, more words|rounds.html#shop|keep going until it is finished||bypass|shop
somebody pays: the answers are the person's|rounds.html#paid|keep doing surveys|0 1|bypass|paid"""


async def main():
    V = "-v" in sys.argv
    A = [a.lower() for a in sys.argv[1:] if a != "-v"]
    L = [x for x in ALL.split("\n") if not A or any(a in x.lower() for a in A)]
    srv, base = serve(R / "pages")
    bad = 0
    async with async_playwright() as pw:
        rig = await Rig(pw).start()
        for line in L:
            name, where, order, want, limits, how = line.split("|")
            page, tab = await rig.tab(f"{base}/{where.split('#')[0]}{'' if '?' in where else '?' + str(abs(hash(name)))}{'#' + where.split('#')[1] if '#' in where else ''}")
            await page.evaluate("() => { localStorage.clear(); }")
            await page.reload()
            await page.wait_for_timeout(200)
            if how == "inside":  # a survey that was opened from the list is in front
                async with rig.ctx.expect_page() as p:
                    await page.click("text=Coffee habits")
                await (await p.value).wait_for_load_state()
                tab = await rig.js("async u => (await chrome.tabs.query({})).find(t => t.url.includes(u)).id", "rounds_s.html")
            try:
                x = await asyncio.wait_for(rig.js(RUN, [order, tab, limits, how == "paid"]), 100)
            except Exception as e:
                x = {"status": "no end", "why": repr(e)[:90], "ms": 0, "check": "", "asked": [], "out": "", "log": await rig.js("() => E.tasks[0] ? E.tasks[0].log.map(l => [l.t, l.what, l.text, l.label].filter(Boolean).join(' ')) : []")}
                await rig.js("() => E.tasks.forEach(t => t.ended || E.stop(t))")
            left = [p for p in rig.ctx.pages if "rounds" in p.url]
            did = json.loads(await left[0].evaluate("() => localStorage.done || '[]'")) if left else []
            got = " ".join(str(d["i"]) for d in did)
            full = all(d["A"] for d in did)
            wrong = [w for w, no in [("surveys " + got, got != want), ("status " + x["status"], x["status"] != "done" and how != "shop"), ("an answer is missing", not full), (f"{len(left)} tabs left", len(left) != (2 if how == "mail" else 1)), ("it asked: " + "; ".join(x["asked"][:3]), how not in ("paid", "mail") and x["asked"]), ("it does not say what is missing", how == "mail" and "e-mail" not in x["out"].lower()), ("it did not ask", how == "paid" and len(x["asked"]) < 6), ("it made something up", how == "paid" and "neutral" in x["out"])] if no]
            bad += bool(wrong)
            print(("NO  " if wrong else "OK  ") + f"{x['ms'] / 1000:.1f} s  {name}: {order[:60]}" + (f"  -> {', '.join(wrong)} | {str(x['why'])[:160]}" if wrong else "") + (f" | check {x['check']}" if x.get("check") else ""), flush=True)
            if V or wrong:
                print("      " + x["out"][:500].replace("\n", " / "))
                for z in x["log"][:60 if V else 34]:
                    print("        ", str(z)[:170])
            for p in rig.ctx.pages[1:]:
                await p.close()
        await rig.stop()
    print(f"{len(L) - bad}/{len(L)}")
    srv.shutdown()
    sys.exit(bad > 0)


asyncio.run(main())
