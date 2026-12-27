"""The machine that reads icons (extension/core/icon.js): draws open icon sets with the very code the agent uses in a page, and learns from the
yes-and-no facts of the drawings which word belongs to which picture. Whole sets are kept back for the test: their style was never seen.

  python train/make_icons.py get             fetches the icon sets (json files of the Iconify collection) into data/icons/
  python train/make_icons.py draw            draws them                                        -> data/icons.npz
  python train/make_icons.py test            trains without the sets in TEST and measures on them
  python train/make_icons.py build           trains on everything                              -> extension/core/icon_model.js
  python train/make_icons.py sheet trash     a picture of all drawings that go by that word    -> data/sheet_trash.png (to look for wrong names)

Only the learned rules go into the extension, none of the pictures. The sets and their licences are named in THIRD_PARTY.md."""
import asyncio, base64, collections, ctypes, json, random, re, sys, urllib.request
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent; ROOT = HERE.parent; DATA = ROOT / "data"; SETS = DATA / "icons"; sys.path.insert(0, str(HERE))
FROM = "https://raw.githubusercontent.com/iconify/icon-sets/master/json/"
# the families of icon sets that are kept back in the test, and all sets (MIT, Apache 2.0, ISC, BSD, CC0, Unlicense, CC BY 4.0)
TEST = "carbon octicon ant-design fa6-solid fa6-regular fa-solid fa-regular la fluent iconoir eva ep codicon teenyicons uil uit uis vaadin zondicons".split()
ALL = TEST + """mdi ic material-symbols tabler feather bi heroicons ph ion lucide ri akar-icons bx bxs gg jam mingcute majesticons foundation clarity system-uicons radix-icons
prime uiw simple-line-icons oi line-md mynaui hugeicons proicons humbleicons quill cil iconamoon solar basil fe charm bytesize subway wpf raphael mi nimbus formkit icon-park-outline
icon-park-solid mage tdesign stash lsicon guidance flowbite memory pixelarticons sidekickicons lineicons weui ci f7 rivet-icons meteor-icons grommet-icons simple-icons""".split()
STYLE = set("""outline outlined line linear fill filled solid bold bolder light thin regular duotone twotone tone two one three four five six seven rounded round sharp baseline ios md alt
variant circle circled square rect rectangle box o f s l r small large lg sm xs xl big mini micro simple broken bulk stroke flat tiny medium default normal basic classic modern a b c
ltr rtl inverse inverted black white sign symbol icon button btn duo double""".split())
MOST = 12          # drawings of one word from one set
OTHERS = 330       # drawings of something else from one set


def words():
    """what each word is called in the sets -> {name: number of the word}, names that are doubtful, names that mislead in one set"""
    order, name, doubt, wrong = [""], {}, set(), set()
    for l in (HERE / "icon_names.txt").read_text(encoding="utf-8").splitlines():
        if not l.strip() or l.startswith("#"): continue
        w, _, ns = l.partition(":"); order.append(w.strip())
        for n in [x.strip() for x in ns.split(",") if x.strip()]:
            if n.startswith("-"): wrong.add(n[1:].rstrip("?").replace(" ", "-", 0))
            elif n.endswith("?"): doubt.add(n[:-1])
            else: name.setdefault(n, len(order) - 1)
    return order, name, doubt, wrong


def plain(name):
    """all readings of a name with fewer and fewer words that only speak of the style"""
    t = [x for x in re.split(r"[-_:]+", re.sub(r"(?<=[a-z])(?=\d)|(?<=\d)(?=[a-z])", "-", name.lower())) if x]; out = [" ".join(t)]
    while len(t) > 1 and (t[0] in {"baseline", "outline", "round", "sharp", "twotone", "ios", "md", "logo", "sharp"} or t[-1] in STYLE or t[-1].isdigit()):
        t = t[1:] if t[0] in {"baseline", "outline", "round", "sharp", "twotone", "ios", "md"} else t[:-1]; out.append(" ".join(t))
    return out


def label(sets, name, table):
    order, names, doubt, wrong = table
    for n in plain(name):
        if f"{sets}/{n}" in wrong or f"{sets}/{n.replace(' ', '-')}" in wrong: return -1
        if n in names: return names[n]
        if n in doubt: return -1
    # a name that holds one of the words among others ("folder check", "user minus") is no fair example of something else
    t = plain(name)[-1].split(); single = {k for k in names if " " not in k}
    return -1 if any(x in single for x in t) else 0


def icons():
    table = words(); rnd = random.Random(7)
    for s in ALL:
        f = SETS / f"{s}.json"
        if not f.exists(): print("not there:", s); continue
        d = json.loads(f.read_text(encoding="utf-8")); W, H = d.get("width", 16), d.get("height", 16); per = collections.defaultdict(list)
        for n, i in d["icons"].items():
            if i.get("hidden") or re.search(r"<mask|<clipPath|<animate|<image|<text", i["body"]) or len(i["body"]) > 9000: continue
            if s == "fluent" and not re.search(r"-(?:16|20|24)-(?:regular|filled)$", n): continue
            k = 0 if s == "simple-icons" else label(s, n, table)
            if k >= 0: per[k].append((n, f'{i.get("left", 0)} {i.get("top", 0)} {i.get("width", W)} {i.get("height", H)}', i["body"]))
        for n, a in d.get("aliases", {}).items():  # another name for the same picture
            p = d["icons"].get(a["parent"]); k = label(s, n, table)
            if p and k > 0 and not (set(a) - {"parent"}) and not any(x[2] == p["body"] for x in per[k]) and not re.search(r"<mask|<clipPath|<animate|<image|<text", p["body"]): per[k].append((n, f'{p.get("left", 0)} {p.get("top", 0)} {p.get("width", W)} {p.get("height", H)}', p["body"]))
        for k, l in per.items():
            rnd.shuffle(l)
            for n, box, body in l[:OTHERS if k == 0 else MOST]:
                yield s, n, k, box, body
                w = re.findall(r'stroke-width="([\d.]+)"', body); pen = w and 'stroke="currentColor"' in body; x, y, bw, bh = map(float, box.split())
                if k == 0: continue
                # the same picture as somebody else would draw it: with a thinner or a thicker pen, a little wider or higher, not quite upright
                for z in rnd.sample([0.6, 1.4] if pen else [], 1 if pen else 0) + rnd.sample(["wide", "high", "left", "right"], 1 if pen else 2):
                    if isinstance(z, float): yield s, f"{n}*{z}", k, box, re.sub(r'stroke-width="([\d.]+)"', lambda m: f'stroke-width="{float(m[1]) * z:.3g}"', body)
                    elif z in ("wide", "high"): yield s, f"{n}*{z}", k, box, f'<g transform="scale({"0.9 1" if z == "high" else "1 0.9"})">{body}</g>'
                    else: yield s, f"{n}*{z}", k, f"{x - bw * .1} {y - bh * .1} {bw * 1.2} {bh * 1.2}", f'<g transform="rotate({-5 if z == "left" else 5} {x + bw / 2} {y + bh / 2})">{body}</g>'


DRAW = """l => { document.body.innerHTML = l.map(([b, x]) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="32" height="32" viewBox="${b}">${x}</svg>`).join(''); const out = [];
  for (const s of document.body.children) { const ink = gbxInk(s); if (!ink) { out.push(''); continue; } const x = gbxInkFacts(ink), b = new Uint8Array(Math.ceil(x.length / 8)); x.forEach((v, i) => { if (v) b[i >> 3] |= 128 >> (i & 7); }); let t = ''; for (const c of b) t += String.fromCharCode(c); out.push(btoa(t)); } return out; }"""


async def draw():
    from playwright.async_api import async_playwright
    rows = list(icons()); print(len(rows), "pictures")
    async with async_playwright() as p:
        b = await p.chromium.launch(); page = await b.new_page(); await page.set_content("<body style='background:#fff;color:#222'>"); await page.add_script_tag(path=str(ROOT / "extension/core/icon.js"))
        names = await page.evaluate("gbxInkNames()"); X, keep = [], []
        for i in range(0, len(rows), 250):
            part = rows[i:i + 250]; got = await page.evaluate(DRAW, [[r[3], r[4]] for r in part])
            for r, g in zip(part, got):
                if g: X.append(np.frombuffer(base64.b64decode(g), dtype=np.uint8)); keep.append(r[:3])
        await b.close()
    np.savez_compressed(DATA / "icons.npz", X=np.stack(X), y=np.array([k[2] for k in keep], dtype=np.int16), sets=np.array([k[0] for k in keep]), names=np.array([k[1] for k in keep]), facts=np.array(names), words=np.array(words()[0]))
    print(len(keep), "drawn,", len(rows) - len(keep), "without a picture,", len(names), "facts")


def load():
    d = np.load(DATA / "icons.npz"); X = np.unpackbits(d["X"], axis=1)[:, :len(d["facts"])]; return X, d["y"].astype(np.int32), d["sets"], d["names"], list(d["facts"]), list(d["words"])


def train(X, y, K, clauses=60, T=40, s=6.0, epochs=30, most=22, seed=1, negation=0):
    from tm import TsetlinMachine
    from train_agent import fastlib
    tm = TsetlinMachine(K, X.shape[1], clauses, T, s, max_literals=most, seed=seed, negation="standard" if negation == 0 else "ondemand"); lib = fastlib(); ptr = lambda a: a.ctypes.data_as(ctypes.c_void_p); X8, y32 = np.ascontiguousarray(X, dtype=np.uint8), np.ascontiguousarray(y, dtype=np.int32)
    lib.tm_set_negation(negation); lib.tm_set_rival(1)
    for e in range(epochs): lib.tm_fit_epoch(ptr(tm.state), ptr(tm.w), ptr(X8), ptr(y32), len(y32), K, tm.C, tm.F, tm.T, tm.s, tm.N, most, seed * 1000 + e)
    lib.tm_set_rival(0); return tm


def fired(tm, X, batch=1500):
    """which rule holds for which picture, as a sparse table"""
    from scipy import sparse
    inc = (tm.state > tm.N).reshape(tm.K * tm.C, -1).astype(np.float32); live = inc.sum(1) > 0; out = []
    for i in range(0, len(X), batch):
        x = X[i:i + batch].astype(np.float32); out.append(sparse.csr_matrix(((1 - np.concatenate([x, 1 - x], axis=1)) @ inc.T < 0.5) & live))
    return sparse.vstack(out, format="csr")


class Votes:
    """The automata find the rules; how much each one counts is set by a convex fit (softmax, votes kept on the side the rule was found for, small ones drop out).
    After it a vote is worth what it says: p = softmax(votes / 100) is the chance that the word is right."""

    def __init__(self, tm):
        self.K, self.C, self.R = tm.K, tm.C, tm.K * tm.C; self.sign = np.tile(np.where(np.arange(tm.C) % 2 == 0, 1.0, -1.0), tm.K).astype(np.float32); self.v = np.zeros(self.R, np.float32); self.b = np.zeros(tm.K, np.float32)

    def split(self, A):  # the rules of each word by themselves: every step is then one plain product
        A = A.astype(np.float32).tocsc(); return [A[:, k * self.C:(k + 1) * self.C].tocsr() for k in range(self.K)]

    def scores(self, A):
        w = self.sign * self.v; return np.stack([M @ w[k * self.C:(k + 1) * self.C] for k, M in enumerate(A if isinstance(A, list) else self.split(A))], axis=1) + self.b

    def fit(self, A, y, steps=260, l1=2e-5, l2=2e-5, rate=0.06):
        L = self.split(A); T = [M.T.tocsr() for M in L]; n = len(y); m, q, mb, qb = np.zeros(self.R, np.float32), np.zeros(self.R, np.float32), np.zeros(self.K, np.float32), np.zeros(self.K, np.float32); self.v[:] = 0.05
        for t in range(1, steps + 1):
            S = self.scores(L); S -= S.max(1, keepdims=True); P = np.exp(S); P /= P.sum(1, keepdims=True); P[np.arange(n), y] -= 1; P /= n
            g = self.sign * np.concatenate([M @ P[:, k] for k, M in enumerate(T)]) + l2 * self.v; gb = P.sum(0); r = rate * (1 if t < steps * 0.6 else 0.3)
            m = 0.9 * m + 0.1 * g; q = 0.999 * q + 0.001 * g * g; step = r / (np.sqrt(q / (1 - 0.999 ** t)) + 1e-6); self.v = np.maximum(0, self.v - step * m / (1 - 0.9 ** t) - step * l1).astype(np.float32)
            mb = 0.9 * mb + 0.1 * gb; qb = 0.999 * qb + 0.001 * gb * gb; self.b -= (r * mb / (1 - 0.9 ** t) / (np.sqrt(qb / (1 - 0.999 ** t)) + 1e-6)).astype(np.float32)
        return self


def chances(S):
    S = S - S.max(1, keepdims=True); P = np.exp(S); return P / P.sum(1, keepdims=True)


def report(P, y, words):
    a = P.argmax(1); top = P[np.arange(len(y)), a]; named = y > 0
    print(f"  pictures with a word: first choice right {100 * np.mean(a[named] == y[named]):.1f} %; pictures of something else taken for a word {100 * np.mean(a[~named] > 0):.1f} %")
    for t in (0.0, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95):
        say = (a > 0) & (top >= t); print(f"  sure of {100 * t:3.0f} %: right {100 * np.mean((say & (a == y))[named]):5.1f} %, wrong {100 * np.mean((say & (a != y))[named]):4.1f} %, something else named {100 * np.mean(say[~named]):4.1f} %; of all it names, right {100 * np.mean(a[say] == y[say]):.1f} %")


def learn(X, y, K, l1=2e-5, steps=260, **o):
    tm = train(X, y, K, **o); return tm, Votes(tm).fit(fired(tm, X), y, l1=l1, steps=steps)


def options(args):
    o = dict(a.split("=") for a in args); return {k: float(v) if "." in v or "e" in v else int(v) for k, v in o.items()}


def test(args):
    X, y, sets, names, facts, ws = load(); held = np.isin(sets, TEST); K = len(ws); first = ~np.char.find(names, "*").astype(bool) | (np.char.find(names, "*") < 0); at = held & first
    print(f"{(~held).sum()} pictures to learn from, {at.sum()} of {len(set(sets[held]))} other sets to test on, {K - 1} words"); o = options(args); l1 = o.pop("l1", 2e-5); steps = o.pop("steps", 260); f = DATA / ("icons_tm_" + "_".join(f"{k}{v}" for k, v in sorted(o.items())) + ".npz")
    if f.exists():
        from tm import TsetlinMachine
        d = np.load(f); tm = TsetlinMachine(K, X.shape[1], int(o.get("clauses", 60)), int(o.get("T", 40)), float(o.get("s", 6.0)), max_literals=22); tm.state, tm.w = d["state"], d["w"]
    else: tm = train(X[~held], y[~held], K, **o); np.savez_compressed(f, state=tm.state, w=tm.w)
    print("  trained", flush=True); A, B = fired(tm, X[~held]), fired(tm, X[at])
    for z in ([l1] if l1 else [5e-6, 2e-5, 8e-5]):
        V = Votes(tm).fit(A, y[~held], l1=z, steps=steps); P = chances(V.scores(B)); print(f"  votes fitted, l1 {z:g}: {int((V.v > 0.005).sum())} of {V.R} rules count"); report(P, y[at], ws); sys.stdout.flush()
    a = P.argmax(1); by = collections.Counter(); bad = collections.defaultdict(collections.Counter)
    for k, z in zip(y[at], a):
        if k: by[k] += 1; bad[k][z] += k != z
    worst = sorted(((sum(bad[k].values()) / n, n, k) for k, n in by.items()), reverse=True)[:30]; print("  weakest words:", "; ".join(f"{ws[k]} {100 - 100 * r:.0f} % of {n} ({', '.join(ws[z] or '-' for z, c in bad[k].most_common(2) if c)})" for r, n, k in worst)); np.savez_compressed(DATA / "icons_test.npz", P=P.astype(np.float32), at=at)


def build(args):
    X, y, sets, names, facts, ws = load(); o = options(args); tm, V = learn(X, y, len(ws), **o); inc = tm.state > tm.N; F = X.shape[1]; b36 = lambda n: np.base_repr(int(n), 36).lower(); rules = []
    for r in np.flatnonzero(V.v > 0.005):
        k, c = divmod(r, tm.C); l = np.flatnonzero(inc[k, c]); v = int(round(100 * V.sign[r] * V.v[r]))
        if v and len(l): rules.append((k, v, l[l < F], l[l >= F] - F))
    js = "// Made by train/make_icons.py: " + f"{len(rules):,} rules over {F:,} facts for {len(ws) - 1} words, found by Tsetlin automata in {len(X):,} drawings of open icon sets.\n"
    js += "globalThis.GBX_ICON = " + json.dumps({"words": ws, "bias": [int(round(100 * b)) for b in V.b], "sure": 0.8}, ensure_ascii=False)[:-1] + ', "rules": "' + ";".join(f"{b36(k)},{'-' if v < 0 else ''}{b36(abs(v))},{'.'.join(map(b36, p))},{'.'.join(map(b36, n))}" for k, v, p, n in rules) + '"};\n'
    (ROOT / "extension/core/icon_model.js").write_text(js, encoding="utf-8", newline="\n"); print(len(rules), "rules,", len(js) // 1000, "kB"); report(chances(V.scores(fired(tm, X))), y, ws)


def sheet(word):
    from playwright.sync_api import sync_playwright
    _, y, sets, names, _, ws = load(); k = ws.index(word); bodies = {(s, n): (b, x) for s, n, kk, b, x in icons() if kk == k and "*" not in n}
    with sync_playwright() as p:
        b = p.chromium.launch(); g = b.new_page(viewport={"width": 1300, "height": 800}); g.set_content("<body style='font:9px sans-serif;display:flex;flex-wrap:wrap;gap:4px;margin:6px'>" + "".join(f'<div style="width:66px;overflow:hidden"><svg width="26" height="26" viewBox="{v}">{x}</svg><br>{s[:12]}<br>{n[:14]}</div>' for (s, n), (v, x) in bodies.items()))
        g.screenshot(path=str(DATA / f"sheet_{word.replace(' ', '_')}.png"), full_page=True); b.close()
    print(len(bodies), "pictures ->", DATA / f"sheet_{word.replace(' ', '_')}.png")


def get():
    SETS.mkdir(parents=True, exist_ok=True)
    for s in ALL:
        if (SETS / f"{s}.json").exists(): continue
        try: (SETS / f"{s}.json").write_bytes(urllib.request.urlopen(urllib.request.Request(FROM + s + ".json", headers={"User-Agent": "icon-training"}), timeout=300).read()); print("got", s)
        except Exception as e: print("not got", s, e)


if __name__ == "__main__":
    a = sys.argv[1:] or ["test"]
    if a[0] == "get": get()
    elif a[0] == "draw": asyncio.run(draw())
    elif a[0] == "test": test(a[1:])
    elif a[0] == "build": build(a[1:])
    elif a[0] == "sheet": sheet(" ".join(a[1:]))
