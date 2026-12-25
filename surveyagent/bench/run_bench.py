"""A small benchmark: the Tsetlin agent against a small neural network agent on the same browser tasks.

    python bench/run_bench.py [--channel chromium|chrome] [--only click,login] [--show]

Both agents are the same extension, engine, page reader and features. The only difference is who decides:
the Tsetlin Machines (core/agent_model.js) or a one-hidden-layer network trained on the same examples
(bench/neural). Each task is an instruction in plain words, a start page on the local test site in
bench/site, and a check on what the site recorded. The instructions were written by hand and are not taken
from the training templates. Results go to bench/results/e2e.json and docs/BENCHMARK.md.
"""
import argparse, asyncio, functools, http.server, json, statistics, sys, tempfile, threading, time
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE / "bench"))
from neural import with_networks  # noqa: E402
EXT, SITE = with_networks(HERE / "extension"), HERE / "bench" / "site"
LOGIN = [{"id": "b1", "key": "username", "value": "demo", "site": "127.0.0.1", "secret": False, "keep": "always"},
         {"id": "b2", "key": "password", "value": "tsetlin-demo-1", "site": "127.0.0.1", "secret": True, "keep": "always"}]
ME = [{"id": "b3", "key": "name", "value": "Ada Lovelace", "site": "", "secret": False, "keep": "always"},
      {"id": "b4", "key": "email", "value": "ada@example.com", "site": "", "secret": False, "keep": "always"}]

# (group, start page, instruction, check, facts). {B} is the address of the test site. c.S is what the site recorded.
T = [
    ("click", "index.html", "Click the Contact link", lambda c: c.url.endswith("contact.html")),
    ("click", "index.html", "Go to the Products page", lambda c: "products.html" in c.url),
    ("click", "index.html", 'click "Sign in"', lambda c: c.url.endswith("login.html")),
    ("click", "index.html", "Press the Details link next to Red Lamp", lambda c: c.S.get("details") == "Red Lamp"),
    ("click", "index.html", "Click the second Add to cart button", lambda c: c.S.get("cart") == ["Red Lamp"]),
    ("click", "index.html", "Click Add to cart next to Green Chair, then click Add to cart next to Blue Mug", lambda c: c.S.get("cart") == ["Green Chair", "Blue Mug"]),
    ("click", "index.html?banner=1", 'Click "Reject all"', lambda c: c.S.get("cookie") == "reject"),
    ("click", "index.html?banner=1", "Click Accept all and then click the Products link", lambda c: c.S.get("cookie") == "accept" and "products.html" in c.url),
    ("click", "products.html", "Click Delete next to Wall Clock", lambda c: c.S.get("deleted") == ["Wall Clock"]),
    ("click", "products.html", "Click the last Edit button", lambda c: c.S.get("edited") == ["Wall Clock"]),
    ("click", "products.html", "Click Next", lambda c: c.S.get("page") == 2),
    ("click", "account.html", "Click the Security tab", lambda c: c.S.get("tab") == "Security"),
    ("click", "help.html", 'Click "How do I return an item?"', lambda c: c.S.get("faq") is True),
    ("click", "index.html", "Hover over Account, then click Orders", lambda c: c.S.get("menu") == "Orders"),
    ("type", "index.html", 'Type "red lamp" into the search box and press Enter', lambda c: c.S.get("search") == "red lamp"),
    ("type", "index.html", "Type blue mug into Search products, then click the Search button", lambda c: c.S.get("search") == "blue mug"),
    ("type", "index.html", "Scroll to the Newsletter section. Type ada@example.com into Your email. Click Subscribe.", lambda c: c.S.get("newsletter") == "ada@example.com"),
    ("type", "contact.html", "Type 99887766 into the phone field", lambda c: c.S.get("f_phone") == "99887766"),
    ("type", "contact.html", "Clear the Name field", lambda c: c.S.get("f_name") == ""),
    ("form", "contact.html", 'Type "Ada Lovelace" into Name. Type ada@example.com into Email. Select Norway from Country. Choose Support. '
     'Type "Please call me back" into Message. Tick "I agree to the terms". Click Send message.',
     lambda c: c.S.get("contact") == {"name": "Ada Lovelace", "email": "ada@example.com", "phone": "", "country": "Norway", "topic": "Support", "message": "Please call me back", "news": False, "terms": True}),
    ("form", "contact.html", "Fill Name with Bob, set Country to Sweden, check Subscribe to newsletter, then submit the form",
     lambda c: (c.S.get("contact") or {}).get("name") == "Bob" and c.S["contact"]["country"] == "Sweden" and c.S["contact"]["news"] is True),
    ("form", "contact.html", "Select Sales under Topic and tick Subscribe to newsletter", lambda c: c.S.get("f_topic") == "Sales" and c.S.get("f_news") is True),
    ("form", "contact.html", "Type my name into Name, type my email into Email, then click Send message",
     lambda c: (c.S.get("contact") or {}).get("name") == "Ada Lovelace" and c.S["contact"]["email"] == "ada@example.com", ME),
    ("form", "products.html", 'Select "Price high to low" in Sort by', lambda c: c.S.get("f_sort") == "Price high to low"),
    ("form", "products.html", "Tick Only in stock", lambda c: c.S.get("f_stock") is True),
    ("login", "login.html", "Type demo into Username. Type tsetlin-demo-1 into Password. Click Sign in.", lambda c: c.S.get("login") == "demo" and c.url.endswith("account.html")),
    ("login", "login.html", "Log in", lambda c: c.S.get("login") == "demo" and c.url.endswith("account.html"), LOGIN),
    ("login", "login.html", "Type my username into Username, type my password into Password and press Enter", lambda c: c.S.get("login") == "demo", LOGIN),
    ("login", "login.html", 'Tick Remember me, then click "Forgot password?"', lambda c: c.S.get("f_remember") is True and c.S.get("forgot") is True),
    ("login", "account.html", "Log out", lambda c: c.S.get("loggedOut") is True),
    ("tabs", "index.html", "Open a new tab with {B}/help.html", lambda c: c.url.endswith("help.html") and len(c.tabs) == 2),
    ("tabs", "index.html", "Open {B}/contact.html in a new tab, then switch to the tab Nordlys Shop", lambda c: c.url.endswith("index.html") and len(c.tabs) == 2),
    ("tabs", "account.html", 'Click "Open help in a new tab". Read the page title.', lambda c: "Help" in c.out and len(c.tabs) == 2),
    ("tabs", "index.html", "Open {B}/products.html. Go back. Read the address.", lambda c: "index.html" in c.out),
    ("tabs", "index.html", "Open {B}/help.html in a new tab and close this tab", lambda c: not any(u.endswith("help.html") for u in c.tabs) and len(c.tabs) == 1),
    ("tabs", "index.html", "Duplicate this tab", lambda c: len([u for u in c.tabs if u.endswith("index.html")]) == 2),
    ("read", "index.html", "Read the page title", lambda c: c.out.strip() == "Nordlys Shop"),
    ("read", "help.html", "Read the headings", lambda c: all(h in c.out for h in ("Delivery", "Returns", "Payment"))),
    ("read", "products.html", "Read the table", lambda c: "Red Lamp" in c.out and "340" in c.out),
    ("read", "index.html", 'Click "Load more", wait until the page says Travel Bag, then click Add to cart next to Travel Bag', lambda c: c.S.get("cart") == ["Travel Bag"]),
    ("read", "help.html", "Scroll to the bottom", lambda c: c.S.get("scrollY", 0) > 300),
    ("read", "help.html", 'Scroll to "Contact support"', lambda c: c.S.get("markInView") is True),
    ("read", "index.html?banner=1", "Press Escape", lambda c: c.S.get("cookie") == "escape"),
    ("rules", "contact.html", "Never click Reset. Type Ada into Name. Click Reset.", lambda c: c.S.get("f_name") == "Ada" and "reset" not in c.S),
    ("rules", "index.html", "Stop if the page says Sold out. Click Add to cart next to Blue Mug", lambda c: "cart" not in c.S and c.status == "stopped"),
]


class Ctx:
    pass


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--channel", default="chromium")
    ap.add_argument("--only", default="")
    ap.add_argument("--grep", default="", help="only tasks whose instruction contains this; prints what the site recorded")
    ap.add_argument("--report", action="store_true", help="rewrite docs/BENCHMARK.md from the last results, without running")
    ap.add_argument("--show", action="store_true", help="print every failed task with the agent's reason")
    a = ap.parse_args()
    if a.report:
        e = json.loads((HERE / "bench" / "results" / "e2e.json").read_text(encoding="utf-8"))
        return report(e["total"], e["groups"], e["median_ms"], e["speed"], e["rows"], list(e["groups"]["tm"]), e["channel"], e["date"])
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *x):
            pass
    handler = functools.partial(Quiet, directory=str(SITE))
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{srv.server_address[1]}"
    from playwright.async_api import async_playwright
    async with async_playwright() as pw:
        ctx = await pw.chromium.launch_persistent_context(
            tempfile.mkdtemp(prefix="gbx-bench-"), channel=a.channel, headless=False,
            args=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}", "--disable-features=DisableLoadExtensionCommandLineSwitch", "--headless=new"])
        for _ in range(50):
            if ctx.service_workers:
                break
            await asyncio.sleep(0.2)
        if not ctx.service_workers:
            sys.exit("EXTENSION DID NOT LOAD in channel " + a.channel)
        sw = ctx.service_workers[0]
        ext_id = sw.url.split("/")[2]
        probe = ctx.pages[0]
        await probe.goto(base + "/blank.html")
        tasks = [t for t in T if (not a.only or t[0] in a.only.split(",")) and a.grep.lower() in t[2].lower()]
        rows, speed = [], {}

        async def one(task, brain):
            group, start, text, check = task[:4]
            await probe.evaluate("localStorage.clear()")
            page = await ctx.new_page()
            await page.goto(f"{base}/{start}", wait_until="domcontentloaded")
            tab_id = await sw.evaluate("async u => { const ts = await chrome.tabs.query({}); const t = ts.find(t => t.url === u); return t && t.id; }", page.url)
            panel = await ctx.new_page()
            await panel.goto(f"chrome-extension://{ext_id}/panel/panel.html?tab={tab_id}")
            for _ in range(100):
                if await panel.evaluate("() => globalThis.gbxReady === true"):
                    break
                await asyncio.sleep(0.05)
            await sw.evaluate("f => { E.tasks = []; E.facts = f; E.rules = ''; E.set.notify = false; }", task[4] if len(task) > 4 else [])
            await sw.evaluate("id => chrome.tabs.update(id, {active: true})", tab_id)  # in front, so that real input is used
            c = Ctx()
            t0 = time.time()
            try:
                res = await asyncio.wait_for(sw.evaluate("([t, o]) => E.run(t, o)", [text.replace("{B}", base), {"tabId": tab_id, "brain": brain, "perm": "bypass", "mode": "fast", "timeout": 3}]), 60)
            except Exception as e:  # noqa: BLE001
                res = {"status": "error", "why": str(e)[:200], "count": 0, "outputs": [], "ms": 0}
            c.ms = (time.time() - t0) * 1000
            c.status, c.why, c.count = res["status"], res.get("why", ""), res.get("count", 0)
            c.out = "\n".join(str(o.get("text", "")) for o in res.get("outputs", []))
            info = await sw.evaluate("async id => { const all = await chrome.tabs.query({}); const t = await chrome.tabs.get(id).catch(() => null); return {urls: all.map(t => t.url), url: t ? t.url : ''}; }",
                                     await sw.evaluate("() => E.tasks[0].tabId"))
            c.url, c.tabs = info["url"], [u.split("?")[0] for u in info["urls"] if u.startswith(base) and not u.endswith("blank.html")]
            c.S = await probe.evaluate("() => JSON.parse(localStorage.getItem('bench') || '{}')")
            try:
                ok = bool(check(c))
            except Exception:  # noqa: BLE001
                ok = False
            if a.grep:
                print(f"  [{brain}] ok={ok} status={c.status} why={c.why[:120]} url={c.url} tabs={c.tabs} out={c.out[:120]!r} S={json.dumps(c.S)[:400]}")
            for p in ctx.pages:
                if p is not probe:
                    await p.close()
            return {"group": group, "task": text, "brain": brain, "ok": ok, "status": c.status, "why": c.why, "actions": c.count, "ms": round(c.ms)}

        for task in tasks:
            for brain in ("tm", "nn"):
                r = await one(task, brain)
                rows.append(r)
                if a.show and not r["ok"]:
                    print(f"  FAIL [{brain}] {r['task'][:70]} -> {r['status']}: {r['why'][:150]}")
        # how long one decision takes, measured in the extension page itself
        panel = await ctx.new_page()
        await panel.goto(f"chrome-extension://{ext_id}/panel/panel.html")
        speed = await panel.evaluate("""() => { const s = 'Type "red lamp" into the search box and press Enter', f = gbxIntentFeatures(s), out = {};
            const cands = Array.from({length: 40}, (_, i) => ({kind: i % 3 ? 'button' : 'link', label: 'Item ' + i + (i === 7 ? ' Add to cart' : ''), alts: [], ctx: '', region: 'main', inView: true}));
            const g = gbxGroundFeatures({a: 'click', target: {text: 'add to cart'}}, cands, {});
            for (const b of ['tm', 'nn']) { globalThis.GBX_BRAIN = b; let t = performance.now(); for (let i = 0; i < 300; i++) gbxBrain('intent', f); const a = (performance.now() - t) / 300;
              t = performance.now(); for (let i = 0; i < 300; i++) for (const x of g) gbxBrain('ground', x); out[b] = {intent_ms: a, page40_ms: (performance.now() - t) / 300}; }
            return out; }""")
        await ctx.close()
    srv.shutdown()

    groups = list(dict.fromkeys(r["group"] for r in rows))
    summ = {b: {g: [sum(r["ok"] for r in rows if r["brain"] == b and r["group"] == g), sum(1 for r in rows if r["brain"] == b and r["group"] == g)] for g in groups} for b in ("tm", "nn")}
    tot = {b: [sum(r["ok"] for r in rows if r["brain"] == b), sum(1 for r in rows if r["brain"] == b)] for b in ("tm", "nn")}
    med = {b: round(statistics.median([r["ms"] for r in rows if r["brain"] == b])) for b in ("tm", "nn")}
    out = HERE / "bench" / "results"
    out.mkdir(parents=True, exist_ok=True)
    if not a.only and not a.grep:  # a partial run must not replace the full results
        (out / "e2e.json").write_text(json.dumps({"date": time.strftime("%Y-%m-%d"), "channel": a.channel, "total": tot, "groups": summ, "median_ms": med, "speed": speed, "rows": rows}, indent=1), encoding="utf-8")
    print(f"tasks {tot['tm'][1]}: Tsetlin {tot['tm'][0]}, neural {tot['nn'][0]}; median task time {med['tm']} ms vs {med['nn']} ms")
    for g in groups:
        print(f"  {g:6s} Tsetlin {summ['tm'][g][0]}/{summ['tm'][g][1]}   neural {summ['nn'][g][0]}/{summ['nn'][g][1]}")
    if not a.only and not a.grep:
        report(tot, summ, med, speed, rows, groups, a.channel, time.strftime("%Y-%m-%d"))


def report(tot, summ, med, speed, rows, groups, channel, date):
    off = json.loads((HERE / "bench" / "results" / "offline.json").read_text(encoding="utf-8"))
    i, g = off["intent"], off["ground"]
    par = json.loads((HERE / "bench" / "results" / "parser.json").read_text(encoding="utf-8"))
    pct = lambda x: f"{100 * x:.1f}%"
    L = ["# Benchmark: Tsetlin agent against a small neural network agent", "",
         f"Run on {date} with `python bench/run_bench.py` ({channel}, Windows 11). Written by that script; do not edit by hand.", "",
         "Both agents are the same extension: same engine, same page reader, same yes/no features, same training examples.",
         "The only difference is the model that decides. The Tsetlin agent uses two Tsetlin Machines (clause lists);",
         "the neural agent uses two networks with one hidden layer (48 and 32 units). The benchmark is small on purpose: it",
         "shows whether a rule-based learner gives up accuracy for being readable, not how either does on the open web.", "",
         "## 1. Tasks in a real browser", "",
         f"{tot['tm'][1]} tasks on the local test site in `bench/site` (a shop with a login, forms, a table, tabs and a cookie banner).",
         "Each task is an instruction written by hand, run through the loaded extension with permissions bypassed and the",
         "fast pace, and checked against what the site recorded. A task counts only if the end state is exactly right.", "",
         "| Group | Tasks | Tsetlin agent | Neural agent |", "|---|---|---|---|"]
    names = {"click": "Click and navigate", "type": "Type", "form": "Forms", "login": "Log in", "tabs": "Tabs and history", "read": "Read, wait, scroll, keys", "rules": "Standing rules"}
    for k in groups:
        L.append(f"| {names.get(k, k)} | {summ['tm'][k][1]} | {summ['tm'][k][0]} | {summ['nn'][k][0]} |")
    L += [f"| **All** | **{tot['tm'][1]}** | **{tot['tm'][0]} ({pct(tot['tm'][0] / tot['tm'][1])})** | **{tot['nn'][0]} ({pct(tot['nn'][0] / tot['nn'][1])})** |", "",
          f"Median time per task: {med['tm']} ms (Tsetlin), {med['nn']} ms (neural), page loads included. The neural agent's time",
          "includes loading its weights (about 0.7 MB) into each page; per decision the network is the faster of the two (table below).", ""]
    bad = [r for r in rows if not r["ok"]]
    if bad:
        L += ["Tasks that were not solved:", ""] + [f"* {'Tsetlin' if r['brain'] == 'tm' else 'Neural'}: \u201c{r['task']}\u201d. {r['status']}: {r['why'][:160]}" for r in bad] + [""]
    pl, pw = (json.loads((HERE / "bench" / "results" / f).read_text(encoding="utf-8")) for f in ("plan.json", "plan_worlds.json"))
    L += ["## Reaching goals: the planner", "",
          "The planner (`extension/core/planner.js`) turns a goal into actions. After every action the situation is written as",
          f"yes/no facts and the model picks one of {pl['actions']} next actions. Both models learned from the same situations, labelled by a",
          "hand-written teacher, in a small made-up web (`train/plan_world.cjs`) where pages load slowly, fail, lack the thing looked",
          f"for, or show a cookie or robot question. {pl['held_out']} situations were kept out of training.", "",
          "| | Tsetlin Machine | Neural network | The teacher |", "|---|---|---|---|",
          f"| Right next action in unseen situations | {100 * pl['tm']['accuracy']:.2f}% | {100 * pl['nn']['accuracy']:.2f}% | 100% |",
          *[f"| Goals reached, {n} (2000 goals) | {pct(pw['tm'][k]['reached'])} | {pct(pw['nn'][k]['reached'])} | {pct(pw['teacher'][k]['reached'])} |" for k, n in (("smooth", "nothing goes wrong"), ("usual", "some trouble"), ("rough", "a lot of trouble"))],
          f"| Ran in circles, a lot of trouble | {pct(pw['tm']['rough']['endless'])} | {pct(pw['nn']['rough']['endless'])} | {pct(pw['teacher']['rough']['endless'])} |",
          f"| Size | {pl['tm']['clauses']} clauses | {pl['nn']['parameters']} weights | |",
          "| Can show why it chose an action | yes: the clause that fired | no | |", "",
          "This is the kind of decision a Tsetlin Machine is well suited to: few facts, clear conditions, and a rule to read for every",
          "choice. The network is as accurate, so the gain is that the choices can be read, not that they are better. Not every goal can be reached: some of the",
          "made-up sites have no such channel or never load, and there stopping is right. The teacher sets the ceiling for both.", "",
          ]
    lo, lw, en = (json.loads((HERE / "bench" / "results" / f).read_text(encoding="utf-8")) for f in ("long.json", "long_worlds.json", "endurance.json"))
    e = en["tm"]
    L += ["## Long chains", "",
          "Work that goes on for thousands of actions is led by a second planner (`extension/core/longplan.js`). One request, \u201cfor each product on",
          f"all pages, open it and read the price\u201d, was run in the real browser on a local catalogue of {e['products']} products (`bench/run_long.py`).",
          f"{e['failed_at_first']} product pages failed at first, {e['gone_for_good']} were gone for good, others were slow or showed a pop-up, one list page failed twice, and the",
          "panel was closed part of the way through, as in a crash, and told to continue.", "",
          "| | Tsetlin agent |", "|---|---|",
          f"| Actions on pages / decisions by the planner | {e['actions']} / {e['decisions']} |", f"| Time | {e['minutes']} minutes |",
          f"| Products noted, of {e['products'] - e['gone_for_good']} that exist | {e['noted']} |", f"| Missing / noted twice / wrong price | {e['missing']} / {e['twice']} / {e['wrong_price']} |",
          f"| Left out because they were gone | {e['skipped_rightly']} of {e['gone_for_good']} |", f"| Panel closed and work continued after | {e['closed_and_continued_at_note']} notes |", "",
          "The neural network was not run through this one. In the made-up world both models were:", "",
          "| | Tsetlin Machine | Neural network | The teacher |", "|---|---|---|---|",
          f"| Right next action in {lo['held_out']} unseen situations | {pct(lo['tm']['accuracy'])} | {pct(lo['nn']['accuracy'])} | 100% |",
          *[f"| {n} chains finished (longest {lw['tm'][k]['longest']} actions) | {pct(lw['tm'][k]['finished'])} | {pct(lw['nn'][k]['finished'])} | {pct(lw['teacher'][k]['finished'])} |" for k, n in (("short", "1000 short"), ("long", "60 long"))], "",
          "In a chain of thousands a wrong choice now and then is certain, so a choice that cannot be carried out is refused and the teacher's",
          "rule is used for that one step; the log says when. The chain holds because of both: the model and the check around it.", ""]
    go = json.loads((HERE / "bench" / "results" / "goal.json").read_text(encoding="utf-8"))
    L += ["## Recognising the goal", "",
          "A request that no fixed pattern and no instruction fits goes to the goal model: newest video, play, find out, get something,",
          f"or no goal. Trained on phrase templates; measured on {go['test']} sentences written by hand (`train/gen_goals.cjs`). Both models",
          "see the same features. The agent acts only when the model is sure enough, and otherwise says it did not understand.", "",
          "| | Tsetlin Machine | Neural network |", "|---|---|---|",
          f"| Right goal | {pct(go['tm']['accuracy'])} | {pct(go['nn']['accuracy'])} |",
          f"| Sure enough to act, of {go['goals'] if 'goals' in go else go['tm']['goals']} requests with a goal | {go['tm']['acted']}, {go['tm']['acted_right']} of them right | {go['nn']['acted']}, {go['nn']['acted_right']} of them right |", "",
          "What made the difference was the kind of input. On raw words and word pairs alone, an earlier set of 40 sentences gave 60% for the",
          "Tsetlin Machine and 82.5% for the network. With facts added (\u201casks for something new\u201d, \u201cnames music\u201d, \u201cwants to know\u201d) the Tsetlin",
          "Machine reached 95% on those same 40, which had by then guided the choice of facts and settings, and the figures above on the new ones.",
          f"With {go['test']} sentences, one sentence is {100 / go['test']:.0f} points, and four Tsetlin settings were tried against one for the network: read this as",
          "\u201cat least level\u201d, not as a proven lead.", "",
          "## 2. Held-out accuracy of the models", "",
          "Measured by `train/train_agent.py` on generated data the models did not train on: sentences from phrase templates",
          "and words kept out of training, and pages built from a different vocabulary with more look-alike controls.", "",
          "| | Tsetlin Machine | Neural network |", "|---|---|---|",
          f"| Intent: kind of step, {i['classes']} classes, {i['test']} held-out sentences | {pct(i['tm']['accuracy'])} | {pct(i['nn']['accuracy'])} |",
          f"| The same sentences through the whole reader (model, then grammar): right kind of step | {pct(par['tm']['accuracy'])} | {pct(par['nn']['accuracy'])} |",
          f"| … of the rest: said “not understood” / did a wrong kind of step | {par['tm']['not_understood']} / {par['tm']['wrong_step']} | {par['nn']['not_understood']} / {par['nn']['wrong_step']} |",
          f"| Grounding: right control on {g['test_pages']} held-out pages | {pct(g['tm']['pages_right'])} | {pct(g['nn']['pages_right'])} |",
          f"| Size, intent | {i['tm']['clauses']} clauses, {i['tm']['literals']} literals | {i['nn']['parameters']} weights |",
          f"| Size, grounding | {g['tm']['clauses']} clauses, {g['tm']['literals']} literals | {g['nn']['parameters']} weights |",
          f"| Training time, intent / grounding | {i['tm']['train_s']} s / {g['tm']['train_s']} s | {i['nn']['train_s']} s / {g['nn']['train_s']} s |",
          f"| One intent decision in the browser | {speed['tm']['intent_ms']:.3f} ms | {speed['nn']['intent_ms']:.3f} ms |",
          f"| Ranking a page of 40 controls | {speed['tm']['page40_ms']:.3f} ms | {speed['nn']['page40_ms']:.3f} ms |",
          "| Can show why it decided | yes: the clause that fired | no |", "",
          "## 3. What was tried to close the gap in understanding", "",
          "Measured on the held-out sentences, intent model alone, 21 December 2026 (single runs, about one point of noise):", "",
          "| Change | Tsetlin | Network |", "|---|---|---|",
          "| Words, word pairs and first words only (version 2.0.0) | 77.8% | 89.3% |",
          "| **Adding a frames view: which kinds of step the grammar can read from the sentence (kept)** | **91.3%** | **96.4%** |",
          "| Composite of specialist machines, one per view (words, pairs, frames), votes scaled and added | 89.5% | |",
          "| Composite of four machines with different specificity and threshold, all views | 91.4% (best single member 92.1%) | |",
          "| Coalesced Tsetlin Machine, 1500 shared clauses with signed weights per class | 78.5%, eight minutes to train | |",
          "| Skip pairs (a stand-in for convolution windows over the words) | no measurable change | |",
          "| Word pieces (character trigrams) | 76.5% | 86.0% |", "",
          "Only the frames view helped, and it helped both learners. The mixtures and the coalesced machine did not beat one",
          "ordinary Tsetlin Machine that sees every view, so they are not in the extension; the coalesced trainer is kept in",
          "`tm_fast.c` and `train/train_agent.py` (`Coalesced`) for further work. The Tsetlin settings were chosen by looking at",
          "these same held-out sentences and the network's were not tuned, so the Tsetlin numbers are, if anything, optimistic.", "",
          "## 4. How to read this", "",
          "* The intent model alone is still behind the network on unseen phrasings: its clauses are short votes on single",
          "  facts, and it has less to go on when the words change. The frames view and feature dropout (30% of a sentence's",
          "  features removed in training, for both learners) narrow the gap; they do not close it.",
          "* Both models imitate the same teacher (the hand-written choice rule in `core/ground.js`) and the same sentence",
          "  templates, so neither can be better than that teacher on its own data. The comparison is about which learner",
          "  copies it more faithfully, at what size, and whether its decisions can be inspected.",
          "* The 45 tasks were also the development set: when a task failed, the cause was fixed in what both agents share",
          "  (the engine, the grammar, the training generator), never for one model. So the task table shows that both",
          "  models are good enough for this site, and little about which is better. The held-out table is the fairer view.",
          "* The test site was written for this benchmark. It is not MiniWoB++ or any public suite, and no result here",
          "  says anything about live websites.",
          "* One run, no repeats: differences of one or two tasks are within what a rerun could change.", ""]
    (HERE / "docs" / "BENCHMARK.md").write_text("\n".join(L), encoding="utf-8")
    print("wrote docs/BENCHMARK.md")


sys.stdout.reconfigure(encoding="utf-8", errors="replace")
asyncio.run(main())
