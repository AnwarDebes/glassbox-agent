"""Names of everyday things in 70 languages, from Wikidata (CC0), for the word books (train/make_lexicon.cjs): data/names.tsv.

The English words are the ones that orders and pages use: every word seen at least three times in the texts in data/ (Chromium, Android, MASSIVE) and in
train/things.txt. A word is looked up as the English name of an item that many Wikipedias write about; the item's names in the other languages are taken.

python train/get_names.py
"""
import collections, json, re, ssl, sys, time, urllib.parse, urllib.request
from pathlib import Path

try:
    import certifi
    TLS = ssl.create_default_context(cafile=certifi.where())
except ImportError:
    TLS = ssl.create_default_context()

HERE = Path(__file__).resolve().parent
DATA = HERE.parent / "data"
LANGS = "af am ar az be bg bn bs ca cs cy da de el es et eu fa fi fil fr gl gu he hi hr hu hy id is it ja jv ka kk km kn ko lt lv mk ml mn mr ms my nb ne nl pa pl pt ro ru si sk sl sq sr sv sw ta te th tr uk ur uz vi zh zh-hans zh-hant".split()
SAY = {}
SMALL = set("the and for with you your from this that are was not can will have has all any our out who how what when where why which there here them they their then than its his her him she but one two now just more most also into over only".split())


def words():
    n = collections.Counter()
    texts = []
    for f in (DATA / "xtb").glob("*_en-GB.xtb"):
        texts += re.findall(r"<translation id=\"\d+\">(.*?)</translation>", f.read_text("utf-8"), re.S)
    for f in (DATA / "android").glob("*/en.xml"):
        texts += re.findall(r"<string[^>]*>(.*?)</string>", f.read_text("utf-8"), re.S)
    texts += (DATA / "massive" / "en-US.txt").read_text("utf-8").splitlines()
    for t in texts:
        n.update(re.findall(r"[a-z]{3,}", re.sub(r"<[^>]+>|&\w+;", " ", t).lower()))
    own = [x.strip().lower() for x in (HERE / "things.txt").read_text("utf-8").split("\n") if x.strip() and x[0] != "#"] if (HERE / "things.txt").exists() else []
    for x in own:
        if "=" in x:  # "property=real estate": looked up as real estate, and called property
            SAY[x.split("=")[1]] = x.split("=")[0]
    return list(dict.fromkeys([x.split("=")[-1] for x in own] + [w for w, c in n.most_common() if c >= 3 and w not in SMALL]))


def ask(some):
    vals = " ".join('"%s"@en' % w for w in some)
    q = "SELECT ?w ?i ?n ?l WHERE { VALUES ?w { %s } ?i rdfs:label ?w ; wikibase:sitelinks ?n . FILTER(?n > 24) ?i rdfs:label ?l . FILTER(LANG(?l) IN (%s)) }" % (vals, ",".join('"%s"' % x for x in LANGS))
    r = urllib.request.Request("https://query.wikidata.org/sparql", data=urllib.parse.urlencode({"query": q, "format": "json"}).encode(), headers={"User-Agent": "wordbook-builder/1.0 (open source browser extension)", "Accept": "application/sparql-results+json"})
    return json.loads(urllib.request.urlopen(r, timeout=90, context=TLS).read())["results"]["bindings"]


if __name__ == "__main__":
    W, out = words(), DATA / "names.tsv"
    done = set(x.split("\t")[0] for x in out.read_text("utf-8").splitlines()) if out.exists() else set()
    W = [w for w in W if w not in done]
    print(len(W), "words to look up", flush=True)
    with out.open("a", encoding="utf-8", newline="\n") as f:
        for i in range(0, len(W), 60):
            for again in range(4):
                try:
                    rows = ask(W[i:i + 60]); break
                except Exception as e:
                    print("again:", str(e)[:100], flush=True); time.sleep(8 * (again + 1)); rows = []
            items = collections.defaultdict(dict)
            for r in rows:
                items[r["w"]["value"]][r["i"]["value"]] = int(r["n"]["value"])
            names = collections.defaultdict(lambda: collections.defaultdict(list))
            for r in rows:
                w, x = r["w"]["value"], items[r["w"]["value"]]
                if r["i"]["value"] in sorted(x, key=lambda k: -x[k])[:3]:
                    l = names[w][r["l"]["xml:lang"]]
                    if r["l"]["value"] not in l:
                        l.append(r["l"]["value"])
            for w in W[i:i + 60]:
                f.write((SAY.get(w) or w) + "\t" + json.dumps(names.get(w, {}), ensure_ascii=False) + "\n")
            f.flush()
            if i % 600 == 0:
                print(i, len(names), flush=True)
            time.sleep(0.6)
