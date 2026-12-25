"""The same few tasks said in many ways (world/many.txt): each must be done, and nothing else may change.
python tests/run_many.py [part of a line ...] [-v]   (-v shows what the agent did when it went wrong)"""
import asyncio, json, os, re, sys, time
from pathlib import Path
from playwright.async_api import async_playwright
sys.path.insert(0, str(Path(__file__).parent))
os.environ.setdefault("TSETLIN_ARGS", '--host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"')  # nothing leaves this computer
from rig import Rig, serve

RUN = """async ([text, tabId]) => { E.limits('bypass'); const x = await E.run(text, {tabId, mode: 'fast', timeout: 3});
  return {status: x.status, why: x.why, ms: x.ms, out: (x.outputs || []).map(o => o.text).join('\\n'), log: x.log.map(l => [l.time - x.log[0].time, l.t, l.what, l.text, l.label].filter(v => v !== undefined && v !== '').join(' '))}; }"""
CHECK = """([check, was, out]) => { const s = window.state, low = x => String(x).toLowerCase(), used = new Set(), key = k => (used.add(k), s[k]), who = p => p.first + ' ' + p.last;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), S = new Proxy(s, {get: (o, k) => (used.add(k), o[k])}); const names = [];
  const P = (first, last, o = {}) => { names.push(first + ' ' + last); return key('people').some(p => p.first === first && p.last === last && Object.entries(o).every(([k, v]) => k === 'phone' ? p[k].replace(/\\D/g, '') === v : p[k] === v)); };
  const gone = (...l) => { names.push(...l); return l.every(n => !key('people').some(p => who(p) === n)); }, fav = (...l) => { names.push(...l); return l.every(n => key('people').some(p => who(p) === n && p.fav)); };
  const cart = (...l) => same([...key('cart')].sort(), l.sort()), ev = (title, date, time, place) => key('events').length === 1 && title.split(' ').every(w => low(s.events[0].title).includes(w)) && s.events[0].date.endsWith(date) && s.events[0].time === time && (!place || place.split(' ').every(w => low(s.events[0].place).includes(w)));
  const says = (...l) => l.some(x => new RegExp('(?<![\\\\p{L}\\\\p{N}])' + x.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&') + '(?![\\\\p{L}\\\\p{N}])', 'iu').test(out)); const ok = !!new Function('s', 'P', 'gone', 'fav', 'cart', 'ev', 'says', 'return ' + check)(S, P, gone, fav, cart, ev, says);
  // everybody and everything that was not named has to be as before
  const other = Object.keys(was).filter(k => !used.has(k) && !same(was[k], s[k])); if (used.has('people')) { for (const p of was.people) if (!names.includes(who(p)) && !s.people.some(q => same(p, q))) other.push(who(p)); for (const q of s.people) if (!names.includes(who(q)) && !was.people.some(p => same(p, q))) other.push(who(q)); if (s.people.length > was.people.length + names.length) other.push('too many contacts'); } return {ok, other}; }"""

async def main():
    a = [x for x in sys.argv[1:] if x != "-v"]; show = "-v" in sys.argv; srv, base = serve(Path(__file__).parent / "world")
    lines = [l.rsplit(" | ", 1) for l in (Path(__file__).parent / "world/many.txt").read_text(encoding="utf-8").splitlines() if " | " in l and not l.startswith("#")]
    lines = [l for l in lines if not a or any(x.lower() in l[0].lower() for x in a)]; good, took = 0, []
    async with async_playwright() as pw:
        rig = await Rig(pw).start(); await rig.js("() => { E.set.notify = false; E.set.ways = false; }")
        for order, check in lines:
            page, tab = await rig.tab(f"{base}/app.html?lang=en"); await page.wait_for_selector("main h1"); was = await page.evaluate("() => JSON.parse(JSON.stringify(window.state))")
            try: x = await asyncio.wait_for(rig.js(RUN, [order, tab]), 40)
            except Exception as e:
                x = {"status": "no end", "why": repr(e)[:80], "ms": 40000, "out": "", "log": await rig.js("() => E.tasks[0] ? E.tasks[0].log.map(l => [l.t, l.what, l.text, l.label].filter(Boolean).join(' ')) : []")}; await rig.js("() => E.tasks.forEach(t => t.ended || E.stop(t))")
            r = await page.evaluate(CHECK, [check, was, x["out"]]); ok = r["ok"] and not r["other"]; good += ok; took.append(x["ms"])
            if not ok or show or a:
                print(("OK  " if ok else "NO  ") + order, f"[{x['ms']} ms] {x['status']}: {(x['why'] or '')[:150]}" + (f"  ALSO CHANGED {r['other']}" if r["other"] else "") + (f"  -> {x['out'][:160]!r}" if x["out"] else ""))
                if show and not ok: print("\n".join("      " + str(z)[:210] for z in x["log"][1:26]))
            await page.close()
        await rig.stop()
    srv.shutdown(); took.sort(); print(f"{good} of {len(lines)} done, median {took[len(took) // 2]} ms"); return good == len(lines)

if __name__ == "__main__":
    os._exit(0 if asyncio.run(main()) else 1)
