"""Benchmarks that others made, run with the extension as it is: no model, no account, no internet.

    python bench/run_public.py miniwob  FOLDER --seeds 0-4            small tasks: the 125 of BrowserGym's board
    python bench/run_public.py infinity FOLDER --level easy,medium    13 whole web apps with a check of the stored data
    python bench/run_public.py warc     FOLDER --split test           recorded copies of real websites

FOLDER is a copy of the benchmark:
    miniwob   https://github.com/Farama-Foundation/miniwob-plusplus
    infinity  https://github.com/web-arena-x/webarena-infinity
    warc      https://github.com/sanjari-orb/warc-bench  (with the files of environments/web_archives)

Every task starts on its own page in a fresh state, gets the words of the benchmark and nothing else, under "No limits" (nobody is there to answer),
and is judged by the benchmark's own check. The browser reaches no other host than this computer.
--only REGEX   some of the tasks        --workers N   browsers side by side
--seconds S    time for one task        --out FILE    every task with its log, as JSON
"""
import argparse
import ast
import asyncio
import gzip
import importlib.util
import json
import os
import re
import socket
import statistics
import subprocess
import sys
import time
import urllib.request
import zipfile
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

HERE = Path(__file__).resolve().parent
sys.stdout.reconfigure(encoding="utf-8")
os.environ.setdefault("TSETLIN_ARGS", '--host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"')
sys.path.insert(0, str(HERE.parent / "tests"))
from rig import RESET, Rig, serve  # noqa: E402

START = """async ([say, tab]) => { E.limits('bypass'); E.set.notify = false; await chrome.tabs.update(tab, {active: true});
  const t = globalThis.__task = E.create(say, {perm: 'bypass', mode: 'fast', tabId: tab, name: 'benchmark'}); E.start(t); }"""
STATE = """() => { const t = globalThis.__task; return {status: t.status, why: t.why || '', ended: !!t.ended, ms: (t.ended || Date.now()) - t.started, answers: t.outputs,
  log: t.log.map(x => [x.time - t.started, x.t, [x.what, x.label, x.text, x.title, x.why].filter(Boolean).join(' ')])}; }"""
HALT = "() => { E.tasks.filter(t => !t.ended).forEach(t => E.stop(t)); }"


async def work(rig, say, tab, seconds, over=None):
    """give the task to the agent and wait until it has ended, until the page says that it is over, or until the time is up"""
    await rig.js(RESET, [])
    await rig.js(START, [say, tab])
    end = time.time() + seconds
    while True:
        state = await rig.js(STATE)
        if state["ended"] or time.time() > end or (over and await over()):
            break
        await asyncio.sleep(0.05)
    if not state["ended"]:
        await asyncio.sleep(0.15)
        state = await rig.js(STATE)
        await rig.js(HALT)
    return state


async def tidy(rig):
    for page in rig.ctx.pages[1:]:
        try:
            await asyncio.wait_for(page.close(), 5)
        except Exception:  # noqa: BLE001
            pass


# ---- MiniWoB++: one small page a task, the page itself gives the reward -------------------------------------------------------------------------------

class MiniWoB:
    """As BrowserGym does it: a reward above 0 is a success, the sentence is taken off the page, leaving the page is a failure, and the ten seconds of the
    original are off. Parts of the sentence that hold no words (a sample of a colour, a small picture) stay visible: they cannot be said in the task."""
    size = (1000, 700)
    BEGIN = """seed => { Math.seedrandom(String(seed)); core.EPISODE_MAX_TIME = 3600000; core.startEpisodeReal();
      for (const id of ['reward-display', 'click-canvas']) { const e = document.getElementById(id); if (e) e.style.display = 'none'; }
      let say = core.getUtterance(); if (typeof say !== 'string') say = say.utterance || String(say); document.getElementById('query').style.visibility = 'hidden';
      for (const e of document.querySelectorAll('#query *')) if (!e.textContent.trim() && !e.childElementCount && e.offsetWidth > 3) e.style.visibility = 'visible'; return say; }"""

    def __init__(self, a):
        self.a = a
        self.srv, self.base = serve(Path(a.folder) / "miniwob" / "html")

    def tasks(self):
        first, _, last = self.a.seeds.partition("-")
        names = (HERE / "miniwob_125.txt").read_text().split()
        return [[{"id": f"{n} {seed}", "name": n, "seed": seed} for seed in range(int(first), int(last or first) + 1)] for n in names]

    async def one(self, rig, t, row):
        page, tab = await rig.tab(f"{self.base}/miniwob/{t['name']}.html")
        await page.wait_for_function("() => typeof core !== 'undefined' && core.cover_div && WOB_TASK_READY", timeout=8000)
        row["say"] = await page.evaluate(self.BEGIN, t["seed"])

        async def reward():
            try:
                return await page.evaluate("() => ({done: WOB_DONE_GLOBAL, raw: WOB_RAW_REWARD_GLOBAL})")
            except Exception:  # noqa: BLE001  (the page was left)
                return {"done": False, "raw": 0}

        async def over():
            return (await reward())["done"]
        t0 = time.time()
        row.update(await work(rig, row["say"], tab, self.a.seconds or 15, over))
        row["ms"] = round((time.time() - t0) * 1000)
        r = await reward()
        if not r["done"]:
            await asyncio.sleep(0.25)
            r = await reward()
        row["ok"] = bool(r["done"] and r["raw"] > 0)


# ---- WebArena-Infinity: whole apps, a Python check looks at what the app has stored -------------------------------------------------------------------

class Infinity:
    """A task counts when its check passes at the end (the rule of the benchmark). Checks that pass before anything was done are counted as well, and named.
    The apps were written in the first week of March 2026 and speak of "next Monday": pages and agent get the clock of 6 March 2026, 10:00."""
    size = (1280, 900)
    CLOCK = """(() => { if (globalThis.__clock) return; globalThis.__clock = 1; const D = Date, off = new D('2026-03-06T10:00:00').getTime() - D.now();
      class X extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + off); } static now() { return D.now() + off; } } globalThis.Date = X; })()"""
    SAFE = {"requests", "json", "re", "datetime", "collections", "math", "copy"}

    def __init__(self, a):
        self.a = a
        self.apps = next(p.parent.parent for p in Path(a.folder).rglob("real-tasks.json"))
        self.running = {}

    def tasks(self):
        out, levels = [], self.a.level.split(",")
        for app in sorted(p.name for p in self.apps.iterdir() if (p / "server.py").exists()):
            L = []
            for kind in ("real", "function"):
                T = json.loads((self.apps / app / f"{kind}-tasks.json").read_text(encoding="utf-8"))
                for t in T if isinstance(T, list) else T["tasks"]:
                    level = t.get("difficulty") or "function"
                    if level in levels:
                        L.append({"id": f"{app}/{t['id']}", "app": app, "level": level, "say": t["instruction"], "check": self.apps / app / t["verify"]})
            out += [L[i:i + 8] for i in range(0, len(L), 8)]
        return out

    def check(self, path):
        """the check of the benchmark; one that wanted more than to read the state of the app would not be run"""
        tree = list(ast.walk(ast.parse(path.read_text(encoding="utf-8"))))
        used = {n.name.split(".")[0] for t in tree if isinstance(t, ast.Import) for n in t.names} | {(t.module or ".").split(".")[0] for t in tree if isinstance(t, ast.ImportFrom)}
        if used - self.SAFE or any(isinstance(t, ast.Name) and t.id in ("open", "exec", "eval", "__import__", "compile") for t in tree):
            raise RuntimeError(f"{path.name} does more than checking")
        spec = importlib.util.spec_from_file_location("check_" + path.stem, path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module.verify

    async def group(self, rig, L):
        """the tasks of one app stay together: its server is started once for them"""
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]
        srv = subprocess.Popen([sys.executable, "-I", "server.py", "--port", str(port)], cwd=self.apps / L[0]["app"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.running[id(rig)] = f"http://127.0.0.1:{port}"
        for _ in range(100):
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{port}/", timeout=2).read()
                break
            except Exception:  # noqa: BLE001
                await asyncio.sleep(0.1)
        await rig.ctx.add_init_script(self.CLOCK)
        return srv

    async def one(self, rig, t, row):
        url, verify = self.running[id(rig)], self.check(t["check"])

        def passes():
            try:
                return bool(verify(url)[0])
            except Exception:  # noqa: BLE001
                return False
        page, tab = await rig.tab(url + "/")
        await asyncio.sleep(0.2)
        await page.evaluate("() => { try { localStorage.clear(); sessionStorage.clear(); } catch (e) {} }")
        await page.goto("about:blank")
        urllib.request.urlopen(urllib.request.Request(url + "/api/reset", method="POST", data=b""), timeout=10).read()
        await page.goto(url + "/", wait_until="load")
        await asyncio.sleep(0.4)
        row["before"] = passes()
        await rig.js("() => { " + self.CLOCK + " }")
        row.update(await work(rig, t["say"], tab, self.a.seconds or 25))
        await asyncio.sleep(0.35)
        row["ok"] = passes()


# ---- WARC-Bench: recorded websites, played back from their archives -----------------------------------------------------------------------------------

LOOSE = {"timestamp", "amp;timestamp", "width", "height", "r", "_", "completion_point", "entry_point", "max_results", "suppress_result_types"}  # the benchmark's own list


def bare(url):
    """an address without the values that change with every visit"""
    s = urlsplit(url)
    q = [(k, "{}" if k in LOOSE or k.startswith(("viewport.", "client_metadata.")) else v) for k, v in parse_qsl(s.query, keep_blank_values=True)]
    return urlunsplit((s.scheme, s.netloc, s.path or "/", urlencode(q), ""))


class Archive:
    """every answer of one recording, found again by its address, its method and what was sent"""

    def __init__(self, path):
        z = zipfile.ZipFile(path)
        self.meta = json.loads(z.read("datapackage.json"))
        made = self.meta.get("created")
        self.begun = datetime.fromisoformat(made.replace("Z", "+00:00")).timestamp() * 1000 if made else None
        records, bodies = list(self.read(gzip.decompress(z.read("archive/data.warc.gz")))), {}
        for r in records:
            if r["kind"] == "response":
                bodies.setdefault(r["sum"], r["load"])
        by, used, self.at = {r["id"]: r for r in records}, set(), defaultdict(list)
        for r in records:
            o = by.get(r["with"])
            if o and (r["kind"] == "request") != (o["kind"] == "request"):
                asked, said = (r, o) if r["kind"] == "request" else (o, r)
                self.at[bare(asked["url"])].append((asked["first"].split(" ")[0], asked["load"], said))
                used |= {asked["id"], said["id"]}
        free = defaultdict(list)
        for r in records:
            if r["id"] not in used and r["kind"] != "request":
                free[r["url"]].append(r)
        for r in records:
            if r["id"] not in used and r["kind"] == "request" and free[r["url"]]:
                self.at[bare(r["url"])].append((r["first"].split(" ")[0], r["load"], free[r["url"]].pop(0)))
        for url, L in free.items():
            self.at[bare(url)] += [("GET", b"", r) for r in L]
        for L in self.at.values():
            for _, _, r in L:
                if r["kind"] == "revisit":
                    r["load"] = bodies.get(r["sum"], b"")

    @staticmethod
    def read(data):
        at = 0
        while at < len(data):
            end = data.find(b"\r\n\r\n", at)
            if end < 0:
                return
            head = {k.strip().lower(): v.strip() for k, _, v in (x.partition(":") for x in data[at:end].decode("utf-8", "replace").split("\r\n")[1:])}
            size = int(head["content-length"])
            block, at = data[end + 4:end + 4 + size], end + 4 + size + 4
            if head.get("warc-type") in ("request", "response", "revisit"):
                top, _, load = block.partition(b"\r\n\r\n")
                lines = top.decode("latin-1").split("\r\n")
                yield {"kind": head["warc-type"], "id": head["warc-record-id"], "with": head.get("warc-concurrent-to"), "url": head.get("warc-target-uri", ""), "first": lines[0], "load": load,
                       "sum": head.get("warc-payload-digest", "").split(":")[-1], "head": [(k.strip().lower(), v.strip()) for k, _, v in (x.partition(":") for x in lines[1:])]}

    def find(self, method, url, sent):
        L, still = [x for x in self.at.get(bare(url), []) if x[0] == method], lambda x: re.sub(rb"timestamp=\d+", b"", x or b"")
        for x in L:
            if still(x[1]) == still(sent):
                return x[2]
        return L[0][2] if L and (method == "GET" or "aura" in url) else None

    async def answer(self, route):
        q = route.request
        if not q.url.startswith("http"):
            return await route.continue_()
        r = self.find(q.method, q.url, q.post_data_buffer)
        try:
            if not r:
                return await route.fulfill(status=404, body='{"error":"not in the archive"}', headers={"content-type": "text/html; charset=UTF-8"})
            head = defaultdict(list)
            for k, v in r["head"]:
                if k[:1] != ":" and k not in ("content-encoding", "content-length", "transfer-encoding", "content-security-policy", "content-security-policy-report-only"):
                    head[k].append(v)
            await route.fulfill(status=int(r["first"].split(" ")[1]), headers={k: ("\n" if k == "set-cookie" else ", ").join(v) for k, v in head.items()}, body=r["load"])
        except Exception:  # noqa: BLE001  (the page went away)
            pass


class Warc:
    """The benchmark's four kinds of check; the clock of the page starts on the day of the recording. Tasks whose recording is not there are left out: the number of tasks is printed."""
    size = (1024, 1024)

    def __init__(self, a):
        self.a = a
        self.root = next(p.parent.parent for p in Path(a.folder).rglob("benchmark_test.json"))

    def tasks(self):
        env, G = self.root / "environments", defaultdict(list)
        listed = set(json.loads((env / "benchmark_test_whitelist.json").read_text(encoding="utf-8"))["task_ids"])
        for split in self.a.split.split(","):
            for t in json.loads((env / f"benchmark_{split}.json").read_text(encoding="utf-8")):
                path = self.root / t["env"]["data_path"]
                if path.suffix == ".wacz" and path.exists() and (split == "dev" or t["task_id"] in listed):
                    G[path].append({"id": f"{path.stem}/{t['task_id']}", "path": path, "say": t["goal"], "url": t["env"]["start_url"], "how": t["eval"]["eval_type"], "want": t["eval"]["evaluate_scripts"][0]["script"]})
        return list(G.values())

    def launch(self, launch):
        async def start(folder, **k):
            return await launch(folder, **{**k, "timezone_id": "UTC", "bypass_csp": True})
        return start

    async def group(self, rig, L):
        ar = Archive(L[0]["path"])
        await rig.ctx.add_init_script("(() => { let s = 1234567890; Math.random = () => (s = (1664525 * s + 1013904223) % 4294967296) / 4294967296; try { delete Navigator.prototype.serviceWorker; } catch (e) {} " + ("" if not ar.begun else
            f"const D = Date, off = {int(ar.begun)} - D.now(); function N(...x) {{ return !new.target ? new D(D.now() + off).toString() : x.length ? new D(...x) : new D(D.now() + off); }} N.prototype = D.prototype; N.now = () => D.now() + off; N.parse = D.parse; N.UTC = D.UTC; globalThis.Date = N; ") + "})();")
        await rig.ctx.route("**/*", ar.answer)
        state = ar.meta.get("browserState") or {}
        for c in state.get("cookies") or []:
            try:
                await rig.ctx.add_cookies([{k: v for k, v in c.items() if k in ("name", "value", "domain", "path", "expires", "httpOnly", "secure", "sameSite") and v is not None}])
            except Exception:  # noqa: BLE001
                pass
        if state.get("localStorage"):
            await rig.ctx.add_init_script("(() => { const x = (" + json.dumps(state["localStorage"]) + ")[location.origin]; if (x) try { for (const k in x) if (localStorage.getItem(k) === null) localStorage.setItem(k, x[k]); } catch (e) {} })();")

    async def passes(self, t, page, said):
        def alike(x, y):
            if type(x) is not type(y):
                return False
            if isinstance(x, dict):
                return set(x) == set(y) and all(str(x[k]).strip() == str(y[k]).strip() for k in y)
            return Counter(map(str, x)) == Counter(map(str, y)) if isinstance(x, list) else x == y
        try:
            if t["how"] == "js_matcher":
                return bool(await asyncio.wait_for(page.evaluate(t["want"]), 10))
            if t["how"] == "url_matcher":
                return page.url == t["want"]
            if t["how"] == "string_matcher":
                return any(x.strip() == t["want"].strip() for x in said)
            return any(alike(json.loads(x), json.loads(t["want"])) for x in said if x.strip()[:1] in "[{")
        except Exception:  # noqa: BLE001
            return False

    async def one(self, rig, t, row):
        def texts(o):
            return [] if o is None else [str(o)] if isinstance(o, (str, int, float)) else [y for x in (o.values() if isinstance(o, dict) else o) for y in texts(x)]
        page = await rig.ctx.new_page()
        page.on("dialog", lambda d: None)
        await page.goto(t["url"], wait_until="domcontentloaded", timeout=30000)
        try:
            await page.wait_for_load_state("load", timeout=8000)
        except Exception:  # noqa: BLE001
            pass
        await asyncio.sleep(1.2)
        tab = await rig.js("async u => (await chrome.tabs.query({})).filter(t => t.url === u).pop()?.id", page.url)
        row["before"] = await self.passes(t, page, [])
        row.update(await work(rig, t["say"], tab, self.a.seconds or 20))
        await asyncio.sleep(0.5)
        last = page if not page.is_closed() else next((p for p in reversed(rig.ctx.pages) if p.url.startswith("http")), page)
        row["ok"] = await self.passes(t, last, texts(row["answers"])) and not row["before"]


# -------------------------------------------------------------------------------------------------------------------------------------------------------

async def main(a):
    from playwright.async_api import async_playwright
    if a.name == "warc":
        os.environ["TSETLIN_ARGS"] = ""  # the pages carry the names of real websites; every request is answered from the archive
    B = {"miniwob": MiniWoB, "infinity": Infinity, "warc": Warc}[a.name](a)
    groups = [g for g in ([t for t in g if re.search(a.only, t["id"])] for g in B.tasks()) if g]
    queue, rows, t0 = asyncio.Queue(), [], time.time()
    for g in groups:
        queue.put_nowait(g)

    async with async_playwright() as pw:
        async def fresh():
            rig = Rig(pw, size=B.size)
            if hasattr(B, "launch"):
                rig.pw = type("Driver", (), {"chromium": type("Chromium", (), {"launch_persistent_context": staticmethod(B.launch(pw.chromium.launch_persistent_context))})})
            return await rig.start()

        async def worker():
            rig = None
            while not queue.empty():
                g = queue.get_nowait()
                if rig and a.name != "miniwob":  # another app or website gets a browser of its own
                    await rig.stop()
                    rig = None
                rig = rig or await fresh()
                server = await B.group(rig, g) if hasattr(B, "group") else None
                for t in g:
                    row = {"id": t["id"], "say": t.get("say", ""), "level": t.get("level", ""), "ok": False, "before": False, "ms": 0}
                    try:
                        await asyncio.wait_for(B.one(rig, t, row), (a.seconds or 25) + 60)
                    except Exception as e:  # noqa: BLE001
                        row["error"] = (str(e) or type(e).__name__)[:300]
                    rows.append(row)
                    print(f"{'yes' if row['ok'] else 'no ':3s} {row['id'][:46]:46s} {row['ms'] / 1000:5.1f} s  {row['say'][:100]!r}  {row.get('status', '')}: {(row.get('error') or row.get('why') or '')[:90]}".replace("\n", " "), flush=True)
                    await tidy(rig)
                if server:
                    server.kill()
            if rig:
                await rig.stop()
        await asyncio.gather(*[worker() for _ in range(min(a.workers, max(1, len(groups))))])

    if a.out:
        Path(a.out).write_text(json.dumps(rows, indent=1, ensure_ascii=False), encoding="utf-8")
    good = [r for r in rows if r["ok"]]
    for level in sorted({r["level"] for r in rows if r["level"]}):
        L = [r for r in rows if r["level"] == level]
        print(f"{level}: {sum(r['ok'] for r in L)} of {len(L)} = {sum(r['ok'] for r in L) / len(L):.1%}, {sum(r['ok'] and r['before'] for r in L)} of them passed before anything was done")
    print(f"{len(good)} of {len(rows)} = {len(good) / max(1, len(rows)):.1%}; errors of the runner {sum('error' in r for r in rows)}; median of the solved {statistics.median([r['ms'] for r in good] or [0]) / 1000:.2f} s; {time.time() - t0:.0f} s in all")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("name", choices=["miniwob", "infinity", "warc"])
    ap.add_argument("folder")
    ap.add_argument("--seeds", default="0-4")
    ap.add_argument("--level", default="easy,medium", help="easy, medium, hard, function")
    ap.add_argument("--split", default="test", help="dev, test")
    ap.add_argument("--only", default=".")
    ap.add_argument("--workers", type=int, default=5)
    ap.add_argument("--seconds", type=float, default=0)
    ap.add_argument("--out", default="")
    asyncio.run(main(ap.parse_args()))
