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

        extra = {}

        async def run_on(url, persona=None, mode="auto", ask_submit=False):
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
            await panel.select_option("#mode", mode)
            await panel.eval_on_selector("#asksubmit", "(e, v) => { e.checked = v; e.dispatchEvent(new Event('change')); }", ask_submit)
            await panel.click("#run")
            asked, badges, pointer = [], set(), set()
            for _ in range(900):  # the extension page's security policy forbids wait_for_function, so poll
                try:  # the page may be between two pages of the survey
                    b = await page.evaluate("() => { const h = document.documentElement.querySelector(':scope > div[data-gbx-overlay]'); return h ? h.getAttribute('data-gbx-overlay') : ''; }")
                except Exception:
                    b = ""
                if b:
                    badges.add(b)
                try:
                    cur = await page.evaluate("() => { const h = document.documentElement.querySelector(':scope > div[data-gbx-cursor]'); return h ? h.getAttribute('data-gbx-cursor') : ''; }")
                except Exception:
                    cur = ""
                if cur:
                    pointer.add(cur)
                if await panel.evaluate("() => !document.getElementById('pending').hidden"):
                    asked.append(await panel.inner_text("#ptext"))
                    await panel.click("#approve")
                    continue
                if await panel.evaluate("() => document.getElementById('stop').disabled && !/Working|Ready|Waiting/.test(document.getElementById('status').textContent)"):
                    break
                await asyncio.sleep(0.05)
            rep = await panel.evaluate("() => { const r = gbxReport(); return {n: r.actions.length, rows: (r.html.match(/<tr><td>/g) || []).length, result: r.info.result}; }")
            extra.update(asked=asked, badges=sorted(badges), report=rep, pointer=len(pointer))
            st = await panel.inner_text("#status")
            log = await panel.eval_on_selector_all("#log .st:not(.runhead):not(.note):not(.end)", "els => els.map(e => e.innerText.split('\\n')[0])")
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
        # monitoring: the badge on the page, approval of every action, approval before submitting, the report
        page_url = (HERE / "external_test.html").as_uri()
        st, log, _ = await run_on(page_url, mode="ask")
        ok1 = (st.startswith("Finished") and len(extra["asked"]) == len(log) == extra["report"]["n"] == extra["report"]["rows"]
               and extra["pointer"] >= 5)
        print(f"ask before each action: {'PASS' if ok1 else 'FAIL'}  approvals {len(extra['asked'])}, actions {len(log)}, "
              f"report rows {extra['report']['rows']}, badges seen {extra['badges']}, pointer positions seen {extra['pointer']}, status: {st[:40]}")
        st, log, _ = await run_on(page_url, mode="auto", ask_submit=True)
        ok2 = st.startswith("Finished") and len(extra["asked"]) == 1 and "hands in the answers" in extra["asked"][0]
        print(f"automatic, ask before submitting: {'PASS' if ok2 else 'FAIL'}  approvals {len(extra['asked'])} "
              f"({extra['asked'][0].splitlines()[0][:50] if extra['asked'] else ''}), actions {len(log)}, badges seen {extra['badges']}")
        st, log, _ = await run_on(page_url, mode="auto", ask_submit=False)
        ok3 = st.startswith("Finished") and not extra["asked"] and "working" in extra["badges"]
        print(f"fully automatic: {'PASS' if ok3 else 'FAIL'}  approvals {len(extra['asked'])}, actions {len(log)}, badges seen {extra['badges']}")
        await ctx.close()

asyncio.run(main())
