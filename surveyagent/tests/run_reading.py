"""How well are pages read that the machines have never seen? Forms and advertisements written by somebody else, each with its truth.

    python tests/run_reading.py            the figures
    python tests/run_reading.py -v         and every field and ad that was read wrongly
"""
import asyncio, collections, json, sys
from pathlib import Path
from playwright.async_api import async_playwright

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "jobs"))
CORE, JOBS = HERE.parent / "extension" / "core", HERE / "jobs"
src = lambda *names: "\n".join((CORE / f"{n}.js").read_text("utf-8") for n in names) + ";0"
FORM, AD = src("tm", "fields", "field_model", "form"), src("goals", "skills", "places", "jobad")
V = "-v" in sys.argv


async def forms(page):
    rows, by, got = json.loads((JOBS / "forms_truth.json").read_text("utf-8")), collections.defaultdict(list), []
    for r in rows:
        by[r["form"]].append(r)
    for name, l in by.items():
        await page.goto((JOBS / "forms" / name).as_uri())
        await page.evaluate(FORM)
        got += [dict(r, **x) for r, x in zip(l, await page.evaluate("""l => { const f = gbxForm(), keys = f.fields.map((x, i) => gbxFieldKey(x, f.fields, i)); return l.map(r => { const e = document.querySelector(r.selector) || [...document.querySelectorAll('*')].map(x => x.shadowRoot && x.shadowRoot.querySelector(r.selector)).find(Boolean);
            const i = e ? f.fields.findIndex(x => { const m = __gbxFields.get(x.key), a = [m.el, ...(m.els || [])]; return a.includes(e) || a.some(y => e.contains(y) || y.contains(e)); }) : -1; return i < 0 ? {seen: false, there: !!e} : {seen: true, read: keys[i].key, rule: keys[i].rule, need: f.fields[i].need, words: f.fields[i].label, as: f.fields[i].kind}; }); }""", l))]
    # some kinds mean the same thing for what is written into the field
    same = [{"date", "start_date"}, {"question_yesno", "question_choice"}, {"message", "question_text"}, {"other_file", "cv_file"}] if "-loose" in sys.argv else []
    ok = lambda r: r["seen"] and (r["read"] == r["key"] or any({r["read"], r["key"]} <= s for s in same))
    seen = [r for r in got if r["seen"] or r["key"] not in ("honeypot", "search")]
    right, job = [r for r in seen if ok(r)], [r for r in seen if r["form"].startswith("job")]
    print(f"forms: {len(by)}, fields: {len(seen)}, found {sum(r['seen'] for r in seen)}, understood {len(right)} ({100 * len(right) / len(seen):.1f} %); job forms alone {100 * sum(ok(r) for r in job) / len(job):.1f} % of {len(job)}")
    need = [r for r in seen if r["seen"]]
    print(f"       must be filled or not: {100 * sum(bool(r['required']) == bool(r['need']) for r in need) / len(need):.1f} % right")
    if V:
        for r in seen:
            if not ok(r):
                print(f"   {r['form'][:22]:22} {r['key']:18} read as {str(r.get('read')):18} {r['kind']:9} {r['label'][:60]!r} | {str(r.get('rule'))[:60]}")
    return len(right) / len(seen)


async def ads(page):
    from jobsite import JobSite
    bad, n = collections.Counter(), 0
    with JobSite() as site:
        for j in site.jobs:
            await page.goto(j["url"])
            await page.evaluate(AD)
            a, n = await page.evaluate("() => gbxJobAd()"), n + 1
            town, there = j["place"].split(",")[0].split(" (")[0].lower(), str(a["place"]).lower()
            way = a["apply"]
            good = dict(title=a["title"].lower() == j["title"].lower(), company=a["company"].lower() == j["employer"].lower(), place=town in there or (j["remote"] and bool(a.get("remote"))), deadline=a["deadline"] == (j["deadline"] or ""),
                        closed=a["closed"] == (not j["open"]) or j["deadline_passed"], way=(way is None or j["form"] != "closed") if j["form"] in ("closed", "iframe") else bool(way) and ("mail" in way) == (j["form"] == "email"))
            for k, v in good.items():
                bad[k] += not v
                if V and not v:
                    print("  ", j["id"], j["layout"], k, "read as", repr(a.get(k) if k != "way" else way))
    print(f"advertisements: {n}, wrong: {dict(bad)}")
    return sum(bad.values())


async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(channel="chromium", headless=False, args=["--headless=new"])
        page = await b.new_page()
        await forms(page)
        await ads(page)
        await b.close()

if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    asyncio.run(main())
