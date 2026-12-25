"""Drive surveys with the extension's JavaScript core (the code that runs inside Chrome) and check it.

    python tests/run_js.py generated --n 40     graded generated surveys, plus a feature-parity check against agent.py
    python tests/run_js.py pages                the three hand-written pages
    python tests/run_js.py url https://...      any address; prints every action
"""
import argparse, asyncio, json, random, sys, time
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE))
import agent, surveys  # noqa: E402

CORE = "\n;".join((HERE / "extension" / "core" / f).read_text(encoding="utf-8")
                  for f in ("model.js", "bring.js", "page.js", "features.js", "tm.js", "step.js"))


async def step(page, persona, memory, dry=False):
    for _ in range(40):
        try:
            if not await page.evaluate("typeof globalThis.gbxStep === 'function'"):
                await page.evaluate(CORE)
            return await page.evaluate("([p, m, o]) => gbxStep(p, m, o)", [persona, memory, {"dry": dry}])
        except Exception as e:
            err = e
            await page.wait_for_timeout(100)
    raise err


async def drive(page, persona, verbose=False, parity=None, max_steps=200):
    memory, pymem, steps, why = {}, {}, 0, "step limit"
    while steps < max_steps:
        if parity is not None:
            d = await step(page, persona, memory, dry=True)
            if not d.get("done"):
                py = agent.featurize(d["obs"], persona, pymem)
                for a, b in zip(d["feats"], py):
                    parity[0] += 1
                    if set(a) != b:
                        parity[1] += 1
                        if len(parity) < 6:
                            parity.append((sorted(set(a) - b), sorted(b - set(a))))
        r = await step(page, persona, memory)
        if r.get("done"):
            why = r["why"]
            break
        e = r["entry"]
        if verbose:
            shown = e["text"] if e["what"] != "click" else e["label"]
            print(f"[{steps + 1:2d}] {e['what']:5s} {e['kind']:8s} Q='{e['question'][:58]}' -> '{shown[:58]}'"
                  + (f" ({e['textKind']})" if e.get("textKind") else "") + (f"  ERROR {e['error']}" if e.get("error") else ""))
        memory[r["key"]] = memory.get(r["key"], 0) + 1
        if parity is not None:
            k = tuple(r["key"].split("\u0001"))
            pymem[k] = pymem.get(k, 0) + 1
        steps += 1
        await page.wait_for_timeout(30 if not verbose else 120)
        try:
            await page.wait_for_load_state("domcontentloaded", timeout=3000)
        except Exception:
            pass
    return steps, why


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["generated", "pages", "url"])
    ap.add_argument("url", nargs="?")
    ap.add_argument("--n", type=int, default=40)
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--disposition", default=None)
    ap.add_argument("--cdp", default=None, help="use an open Chrome instead of starting one")
    ap.add_argument("--headed", action="store_true")
    a = ap.parse_args()
    from playwright.async_api import async_playwright
    async with async_playwright() as pw:
        if a.cdp:
            browser = await pw.chromium.connect_over_cdp(a.cdp)
            ctx = browser.contexts[0]
        else:
            browser = await pw.chromium.launch(channel="chrome", headless=not a.headed)
            ctx = await browser.new_context()
        if a.cmd == "generated":
            server, parity, res = surveys.SurveyServer(), [0, 0], []
            sem = asyncio.Semaphore(4)

            async def one(seed, split):
                async with sem:
                    s = server.create(seed, split)
                    page = await ctx.new_page()
                    await page.goto(f"{server.base}/s/{s.sid}/0")
                    steps, why = await drive(page, s.persona, parity=parity)
                    await page.close()
                    g = s.grade()
                    g.update(seed=seed, split=split, steps=steps, why=why, theme=f"{s.theme['opt']}/{s.theme['wrap']}")
                    res.append(g)
            t0 = time.time()
            await asyncio.gather(*[one(700000 + i, "held" if i % 2 else "train") for i in range(a.n)])
            done = sum(r["done"] for r in res)
            perfect = sum(r["done"] and r["correct"] == r["n"] for r in res)
            print(f"generated surveys, JavaScript core: {len(res)} run in {time.time() - t0:.0f}s")
            print(f"  completed {done}/{len(res)}; completed with every answer right {perfect}/{len(res)}")
            print(f"  answers right {sum(r['correct'] for r in res)}/{sum(r['n'] for r in res)}; "
                  f"attention checks {sum(r['attn_ok'] for r in res)}/{sum(r['attn_n'] for r in res)}")
            print(f"  feature parity with agent.py: {parity[0] - parity[1]}/{parity[0]} controls identical")
            for d in parity[2:]:
                print("    only in JS:", d[0][:8], "| only in Python:", d[1][:8])
            for r in res:
                if not r["done"] or r["correct"] != r["n"]:
                    print(f"  seed {r['seed']} {r['theme']}: done={r['done']} {r['why']} wrong={r['wrong'][:3]}")
        else:
            persona = surveys.make_persona(random.Random(a.seed))
            if a.disposition:
                persona["disposition"] = a.disposition
            print("persona:", json.dumps(persona))
            urls = [a.url] if a.cmd == "url" else [(HERE / f).as_uri() for f in
                                                   ("external_test.html", "test_onepage.html", "test_signup.html")]
            for u in urls:
                page = await ctx.new_page()
                await page.goto(u, wait_until="domcontentloaded")
                await page.wait_for_timeout(2500 if u.startswith("http") else 300)
                print("---", u[-70:])
                t0 = time.time()
                steps, why = await drive(page, persona, verbose=True)
                print(f"--- {steps} actions in {time.time() - t0:.1f}s: {why}")
                print("    page now:", " ".join((await page.inner_text("body")).split())[:420])
                if not a.cdp:
                    await page.close()
        if not a.cdp:
            await browser.close()

asyncio.run(main())
