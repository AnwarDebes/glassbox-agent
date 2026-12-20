"""Load the extension into a browser and drive it through its own side panel page.

    python tests/run_extension.py [--n 12] [--channel chromium|chrome]

Opens generated surveys (graded) and the hand-written pages, opens the side panel page pointed at each tab,
presses "Answer this page" and reads the panel's status and the result.
"""
import argparse, asyncio, json, sys, tempfile, time
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE))
import surveys  # noqa: E402

EXT = str(HERE / "extension")


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=12)
    ap.add_argument("--channel", default="chromium")
    ap.add_argument("--url", action="append", default=[])
    a = ap.parse_args()
    from playwright.async_api import async_playwright
    async with async_playwright() as pw:
        args = [f"--disable-extensions-except={EXT}", f"--load-extension={EXT}",
                "--disable-features=DisableLoadExtensionCommandLineSwitch"]
        ctx = await pw.chromium.launch_persistent_context(tempfile.mkdtemp(prefix="gbx-ext-"), channel=a.channel,
                                                          headless=False, args=args + ["--headless=new"])
        for _ in range(50):
            if ctx.service_workers:
                break
            await asyncio.sleep(0.2)
        if not ctx.service_workers:
            print("EXTENSION DID NOT LOAD in channel", a.channel)
            await ctx.close()
            return
        sw = ctx.service_workers[0]
        ext_id = sw.url.split("/")[2]
        print("extension loaded, id", ext_id)

        async def run_on(url, persona=None):
            page = await ctx.new_page()
            await page.goto(url, wait_until="domcontentloaded")
            await page.wait_for_timeout(2500 if url.startswith("http") and "127.0.0.1" not in url else 200)
            tab_id = await sw.evaluate("async u => { const ts = await chrome.tabs.query({}); const t = ts.find(t => t.url === u); return t && t.id; }", page.url)
            panel = await ctx.new_page()
            await panel.goto(f"chrome-extension://{ext_id}/sidepanel.html?tab={tab_id}")
            if persona:
                for k, v in persona.items():
                    val = ", ".join(v) if isinstance(v, list) else ("yes" if v is True else "no" if v is False else str(v))
                    await panel.eval_on_selector(f"#p_{k}", "(e, v) => { e.value = v; e.dispatchEvent(new Event('change')); }", val)
            await panel.select_option("#speed", "0")
            await panel.click("#run")
            for _ in range(600):  # the extension page's security policy forbids wait_for_function, so poll
                if await panel.evaluate("() => document.getElementById('stop').disabled && !/Working|Ready/.test(document.getElementById('status').textContent)"):
                    break
                await asyncio.sleep(0.15)
            st = await panel.inner_text("#status")
            log = await panel.eval_on_selector_all("#log .st", "els => els.map(e => e.innerText.split('\\n')[0])")
            body = " ".join((await page.inner_text("body")).split())[:300]
            await panel.close()
            await page.close()
            return st, log, body

        server = surveys.SurveyServer()
        res = []
        t0 = time.time()
        for i in range(a.n):
            s = server.create(710000 + i, "held" if i % 2 else "train")
            st, log, _ = await run_on(f"{server.base}/s/{s.sid}/0", s.persona)
            g = s.grade()
            res.append(g)
            if not g["done"] or g["correct"] != g["n"]:
                print(f"  seed {s.seed}: done={g['done']} {st} wrong={g['wrong'][:2]}")
        if res:
            print(f"generated surveys through the extension panel: {sum(r['done'] for r in res)}/{len(res)} completed, "
                  f"{sum(r['done'] and r['correct'] == r['n'] for r in res)}/{len(res)} with every answer right, "
                  f"answers {sum(r['correct'] for r in res)}/{sum(r['n'] for r in res)}, {time.time() - t0:.0f}s")
        for u in [(HERE / f).as_uri() for f in ("external_test.html", "test_onepage.html", "test_signup.html")] + a.url:
            st, log, body = await run_on(u)
            print("---", u[-60:], "\n    panel:", st, "\n    page:", body[:230])
            if a.url and u in a.url:
                for l in log:
                    print("     ", l[:110])
        await ctx.close()

asyncio.run(main())
