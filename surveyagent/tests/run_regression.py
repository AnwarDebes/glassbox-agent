"""Regression pages for the JavaScript core: Norwegian navigation, profile questions, free text, slow pages.

    python tests/run_regression.py            every check, one PASS/FAIL line each; exit code 1 if any fail
    python tests/run_regression.py --headed   the same, in a visible Chrome
"""
import argparse, asyncio, json, random, re, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE))
import surveys  # noqa: E402

CORE_DIR = HERE / "extension" / "core"
# the same file list as run_js.py (read from it so the two cannot drift); files that do not exist are skipped
_m = re.search(r'for f in \(([^)]*\.js"[^)]*)\)', (HERE / "tests" / "run_js.py").read_text(encoding="utf-8"))
FILES = re.findall(r'"([\w.]+\.js)"', _m.group(1)) if _m else ["model.js", "bring.js", "page.js", "features.js", "tm.js", "step.js"]
CORE = "\n;".join((CORE_DIR / f).read_text(encoding="utf-8") for f in FILES if (CORE_DIR / f).exists())
PAGES = HERE / "tests" / "pages"


async def step(page, persona, memory):
    for _ in range(40):
        try:
            if not await page.evaluate("typeof globalThis.gbxStep === 'function'"):
                await page.evaluate(CORE)
            return await page.evaluate("([p, m, o]) => gbxStep(p, m, o)", [persona, memory, {"dry": False}])
        except Exception as e:
            err = e
            await page.wait_for_timeout(100)
    raise err


async def drive(page, persona, max_steps=30, retries=0):
    """Returns (entries, reason, why). `retries`: how often to wait 700 ms and try again after 'unconfirmed'."""
    memory, entries, left = {}, [], retries
    while len(entries) < max_steps:
        r = await step(page, persona, memory)
        if r.get("done"):
            if r.get("reason") == "unconfirmed" and left > 0:
                left -= 1
                await page.wait_for_timeout(700)
                continue
            return entries, r.get("reason"), r.get("why")
        left = retries
        entries.append(r["entry"])
        memory[r["key"]] = memory.get(r["key"], 0) + 1
        await page.wait_for_timeout(30)
    return entries, "step limit", "step limit"


def shown(entries):
    return [f"{e['what']} {e['kind']} Q='{e['question'][:40]}' -> '{(e['text'] if e['what'] != 'click' else e['label'])[:60]}'"
            for e in entries]


async def run(ctx, name, persona, retries=0):
    page = await ctx.new_page()
    await page.goto((PAGES / name).as_uri(), wait_until="domcontentloaded")
    await page.wait_for_timeout(200)
    try:
        entries, reason, why = await drive(page, persona, retries=retries)
        free = await page.evaluate("globalThis.GBX_FREE_TEXT || null")
    except Exception as e:
        entries, reason, why, free = [], "error", f"{type(e).__name__}: {str(e)[:300]}", None
    raw = await page.evaluate("(document.getElementById('result') || {}).textContent || null")
    await page.close()
    return dict(entries=entries, reason=reason, why=why, result=json.loads(raw) if raw else None, free=free)


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--headed", action="store_true")
    a = ap.parse_args()
    persona = surveys.make_persona(random.Random(7))
    persona.update(gender="male", age=25)
    failed = []

    def check(label, ok, r, detail=""):
        print(f"{'PASS' if ok else 'FAIL'}  {label}")
        if not ok:
            failed.append(label)
            if detail:
                print(f"      {detail}")
            print(f"      stopped: {r['reason']} ({r['why']}); result: {json.dumps(r['result'], ensure_ascii=False)}")
            for line in shown(r["entries"]) or ["(no actions)"]:
                print(f"      - {line}")

    from playwright.async_api import async_playwright
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(channel="chrome", headless=not a.headed)
        ctx = await browser.new_context()

        for name in ("welcome_neste", "welcome_raquo", "welcome_icon", "welcome_icon_aria"):
            r = await run(ctx, name + ".html", persona)
            check(f"{name}: reaches the final step", r["result"] is not None, r)
            check(f"{name}: stop reason is completed", r["reason"] == "completed", r)

        r = await run(ctx, "norwegian_profile.html", persona)
        res = r["result"] or {}
        check("norwegian_profile: gender is Mann in both steps", (res.get("kjonn"), res.get("kjonn2")) == ("Mann", "Mann"), r,
              f"got step 1 {res.get('kjonn')!r}, step 2 {res.get('kjonn2')!r}")
        check("norwegian_profile: age is 25 in both steps", (res.get("alder"), res.get("alder2")) == ("25", "25"), r,
              f"got step 1 {res.get('alder')!r}, step 2 {res.get('alder2')!r}")

        for disp in ("pos", "neu", "neg"):
            r = await run(ctx, "fix_text.html", dict(persona, disposition=disp))
            typed = [e["text"] for e in r["entries"] if e["what"] == "type"]
            want = ((r["free"] or {}).get("improve") or {}).get(disp) or []
            check(f"fix_text [{disp}]: typed text is an 'improve' answer for {disp}", len(typed) == 1 and typed[0] in want, r,
                  f"typed {typed!r}")
            check(f"fix_text [{disp}]: stop reason is completed", r["reason"] == "completed", r)

        r = await run(ctx, "delayed.html", persona, retries=6)
        check("delayed: completes when 'unconfirmed' is retried (6 x 700 ms)",
              r["result"] is not None and r["reason"] == "completed", r)
        await browser.close()

    print(f"{'FAILED' if failed else 'OK'}: {len(failed)} failing check(s)" + (": " + "; ".join(failed) if failed else ""))
    sys.exit(1 if failed else 0)

asyncio.run(main())
