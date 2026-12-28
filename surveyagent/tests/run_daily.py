"""Everyday orders on small pages that show nothing of what they do (daily/orders.txt): a mailbox, a feed, a shop, settings, a timetable.
python tests/run_daily.py [part of a page or order ...] [-v]   (-v shows what the agent did when it went wrong)
Orders and pages of your own: ORDERS=<file with lines "page | order | check"> PAGES=<folder with the pages, and a file orders.txt in it>"""
import asyncio, base64, json, os, re, sys
from pathlib import Path
from playwright.async_api import async_playwright
HERE = Path(__file__).parent; sys.path.insert(0, str(HERE))
os.environ.setdefault("TSETLIN_ARGS", '--host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"')  # nothing leaves this computer
os.environ.setdefault("TSETLIN_DAY", "2026-12-27T10:00")  # a Sunday; with another day the same orders show whether the agent can count days (TSETLIN_DAY="" is the real clock)
from rig import Rig, serve

RUN = """async ([text, tabId]) => { globalThis.GBX_TRACE = 1; E.limits('bypass'); const x = await E.run(text, {tabId, mode: 'fast', timeout: 3}); const s = E.tasks[0].steps.find(s => s.st && s.st.map);
  return {status: x.status, why: x.why, ms: x.ms, out: (x.outputs || []).map(o => (o.title || '') + ' ' + o.text).join('\\n'), log: x.log.map(l => [l.time - x.log[0].time, l.t, l.what, l.text, l.label, l.rule ? '<' + l.rule + '>' : ''].filter(v => v !== undefined && v !== '').join(' ')),
    map: (s ? s.st.map : []).map(m => [m.at, m.front ? '[' + m.front + ']' : '', (m.inside || []).toString().slice(0, 60), (m.top || []).join(' ; ') || m.url].filter(Boolean).join(' '))}; }"""


def right(check, did, out, status="done"):
    """a, b: all of them; a/b: one of them; !a: must not be there; a x2: twice; =a: in the answer; =!a: not in the answer; =a/=b: one of them in the answer; ==a, b: this and nothing else, letter by letter;
    =Yes, =No: that is the answer of a task that was done ("Not done" is no "No")"""
    if check.startswith("=="):
        return "" if out.rstrip().endswith((" " + check[2:], "\n" + check[2:])) else check
    for part in check.split(", "):
        no, part = part.startswith("!"), part.lstrip("!")
        if part.startswith("=!"):
            ok = part[2:].lower() not in out.lower()
        elif part.startswith("=") and "/=" in part:
            ok = any(not right(x, did, out, status) for x in ("=" + part[1:]).split("/") if x.startswith("="))
        elif part in ("=Yes", "=No"):
            ok = status == "done" and bool(re.search(rf"(?<!\w){part[1:]}(?=\s*(?:[:.,!]|\n|$))", out))
        elif part.startswith("="):
            ok = part[1:].lower() in out.lower()
        else:
            times = int(part[-1]) if part[-3:-1] == " x" else 1
            ok = any(sum(p.lower() in d.lower() for d in did) >= times for p in (part[:-3] if times > 1 else part).split("/"))
        if ok == no:
            return part if not no else "not: " + part
    return ""


async def main():
    a = [x for x in sys.argv[1:] if x != "-v"]; show = "-v" in sys.argv; srv, base = serve(Path(os.environ.get("PAGES") or HERE / "daily")); good, took = 0, []
    lines = [l.split(" | ") for l in Path(os.environ.get("ORDERS") or HERE / "daily/orders.txt").read_text(encoding="utf-8").splitlines() if " | " in l and not l.startswith("#")]
    lines = [l for l in lines if not a or any(x.lower() in (l[0] + " " + l[1]).lower() for x in a)]
    async with async_playwright() as pw:
        rig = await Rig(pw).start(); await rig.js("() => { E.set.notify = false; E.set.ways = false; }")
        await rig.js("async b64 => { await API.addDoc({name: 'aiko.png', type: 'image/png', kind: 'other', b64}); }", base64.b64encode(bytes.fromhex("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5f0000000049454e44ae426082")).decode())
        await rig.js("async b64 => { for (const [name, kind] of [['statement.pdf', 'other'], ['Aiko CV.pdf', 'cv']]) await API.addDoc({name, type: 'application/pdf', kind, b64}); E.facts = [{id: 'f1', key: 'name', value: 'Aiko Tan', site: '', secret: false, keep: 'always'}, {id: 'f2', key: 'email', value: 'aiko@example.com', site: '', secret: false, keep: 'always'}]; }", base64.b64encode(b"%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF").decode())
        store = await rig.ctx.new_page(); await store.goto(f"{base}/orders.txt")  # reads what the pages noted, wherever the agent went
        for name, order, check in lines:
            if store.is_closed(): store = await rig.ctx.new_page()
            if not store.url.startswith(base): await store.goto(f"{base}/orders.txt")
            await store.evaluate("() => localStorage.clear()"); page, tab = await rig.tab(f"{base}/{re.sub(r'(?=[?#]|$)', '.html', name, count=1)}")
            try: x = await asyncio.wait_for(rig.js(RUN, [order, tab]), 60)
            except Exception as e:
                x = {"status": "no end", "why": repr(e)[:80], "ms": 60000, "out": "", "map": [], "log": await rig.js("() => E.tasks[0] ? E.tasks[0].log.map(l => [l.t, l.what, l.text, l.label].filter(Boolean).join(' ')) : []")}; await rig.js("() => { for (const t of E.tasks) if (!t.ended) E.stop(t.id); }")
            if not store.url.startswith(base): await store.goto(f"{base}/orders.txt")
            did = await store.evaluate("() => [...JSON.parse(localStorage.getItem('did') || '[]'), ...['title', 'text'].filter(k => localStorage.getItem(k)).map(k => k + ': ' + localStorage.getItem(k))]")
            miss = right(check, did, x["out"], x["status"]); good += not miss; took.append(x["ms"])
            if miss or show or a:
                print(("NO  " if miss else "OK  ") + f"{name}: {order} [{x['ms']} ms] {x['status']}: {(x['why'] or '')[:170]}" + (f"\n      missing {miss!r}, the page noted {json.dumps(did, ensure_ascii=False)[:260]}" if miss else "") + (f"  -> {x['out'][:160]!r}" if x["out"] else ""), flush=True)
                if show and (miss or os.environ.get("LOGALL")): print("\n".join("      " + str(z)[:230] for z in x["log"][1:int(os.environ.get("LOGN", 26))] + ["@ " + m for m in x["map"][:int(os.environ.get("MAPN", 14))]]))
            for p in rig.ctx.pages:
                if p != store and p.url.startswith(("http", "about:", "chrome-error:")): await p.close()
        await rig.stop()
    srv.shutdown(); took.sort(); print(f"{good} of {len(lines)} done, median {took[len(took) // 2]} ms"); return good == len(lines)

if __name__ == "__main__":
    os._exit(0 if asyncio.run(main()) else 1)
