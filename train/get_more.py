"""More open texts that exist in many languages, for the word books (train/make_lexicon.cjs): data/more/<source>/<language>.tsv, one line "key<tab>text".

  places   names of 1,500 kinds of places and shops, OpenStreetMap's id-tagging-schema (ISC)
  shop     Solidus and its translations (BSD-3-Clause)
  chat     Zulip (Apache-2.0)
  meet     Jitsi Meet (Apache-2.0)
  admin    Django's own pages (BSD-3-Clause)

python train/get_more.py [source …]
"""
import concurrent.futures as cf, json, re, ssl, sys, urllib.request
from pathlib import Path

try:
    import certifi
    TLS = ssl.create_default_context(cafile=certifi.where())
except ImportError:
    TLS = ssl.create_default_context()
OUT = Path(__file__).resolve().parent.parent / "data" / "more"
RAW = "https://raw.githubusercontent.com/"
LANGS = "af am ar az be bg bn bs ca cs cy da de el es et eu fa fi fil fr gl gu he hi hr hu hy id is it ja ka kk km kn ko lt lv mk ml mn mr ms ne nl no pa pl pt ro ru si sk sl sq sr sv ta te th tr uk ur uz vi zh tw".split()
SRC = {
    "places": (RAW + "openstreetmap/id-tagging-schema/main/dist/translations/%s.json", "en", {"no": ["nb", "no"], "pt": ["pt-BR", "pt"], "zh": ["zh-CN"], "tw": ["zh-TW"], "sr": ["sr"], "fil": ["tl", "fil"]}),
    "shop": (RAW + "solidusio-contrib/solidus_i18n/main/config/locales/%s.yml", RAW + "solidusio/solidus/main/core/config/locales/en.yml", {"no": ["nb", "no"], "pt": ["pt-BR", "pt"], "zh": ["zh-CN"], "tw": ["zh-TW"], "sl": ["sl-SI", "sl"]}),
    "chat": (RAW + "zulip/zulip/main/locale/%s/translations.json", None, {"no": ["nb_NO", "nb"], "pt": ["pt_BR", "pt"], "zh": ["zh_Hans", "zh_CN"], "tw": ["zh_TW", "zh_Hant"], "en": []}),
    "meet": (RAW + "jitsi/jitsi-meet/master/lang/main-%s.json", RAW + "jitsi/jitsi-meet/master/lang/main.json", {"no": ["no", "nb"], "pt": ["ptBR", "pt"], "zh": ["zhCN"], "tw": ["zhTW"]}),
    "admin": (RAW + "django/django/main/django/contrib/admin/locale/%s/LC_MESSAGES/django.po", None, {"no": ["nb"], "pt": ["pt_BR", "pt"], "zh": ["zh_Hans"], "tw": ["zh_Hant"], "sr": ["sr"]}),
}


def get(u):
    try:
        return urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"}), timeout=60, context=TLS).read().decode("utf-8")
    except Exception:
        return None


def flat(o, at=""):
    if isinstance(o, dict):
        for k, v in o.items():
            yield from flat(v, f"{at}/{k}")
    elif isinstance(o, list):
        for i, v in enumerate(o):
            yield from flat(v, f"{at}/{i}")
    elif isinstance(o, str):
        yield at, o


def rows(source, text, lang):
    if source == "shop":
        import yaml
        o = yaml.safe_load(re.sub(r"(?m)^(\s*)(no|yes|on|off):", r"\1'\2':", text))
        return list(flat(next(iter(o.values()))))
    if source == "admin":
        return [(json.loads('"' + a + '"'), json.loads('"' + b + '"')) for a, b in re.findall(r'\nmsgid "([^"\n]+)"\nmsgstr "([^"\n]+)"\n', text.replace('\\"', "\u201d"))]
    o = json.loads(text)
    if source == "chat":
        return [(k, v) for k, v in o.items() if isinstance(v, str) and v]
    if source == "places":
        o = next(iter(o.values())).get("presets", o)
        return [(k, v) for k, v in flat(o) if not k.endswith("/terms")]
    return list(flat(o))


def one(job):
    source, lang = job
    url, english, codes = SRC[source]
    p = OUT / source / f"{lang}.tsv"
    if p.exists():
        return "had"
    if lang == "en" and english is None:
        return ""
    urls = [english if "/" in (english or "") else url % "en"] if lang == "en" else [url % c for c in codes.get(lang, [lang])]
    for u in urls:
        t = get(u)
        if t:
            try:
                r = rows(source, t, lang)
            except Exception as e:
                return f"{source} {lang}: {str(e)[:80]}"
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text("".join(f"{' '.join(k.split())}\t{' '.join(v.split())}\n" for k, v in r if v.strip()), encoding="utf-8", newline="\n")
            return len(r)
    return ""


if __name__ == "__main__":
    for s in sys.argv[1:] or SRC:
        with cf.ThreadPoolExecutor(6) as ex:
            r = list(ex.map(one, [(s, l) for l in ["en", *LANGS]]))
        print(s, sum(isinstance(x, int) for x in r), "languages,", sum(x for x in r if isinstance(x, int)), "texts;", [x for x in r if isinstance(x, str) and ":" in x][:3], flush=True)
        # the English side of sources whose keys are the English text
        d = OUT / s
        if SRC[s][1] is None and d.exists():
            keys = {}
            for f in d.glob("*.tsv"):
                if f.name != "en.tsv":
                    for l in f.read_text("utf-8").splitlines():
                        keys[l.split("\t")[0]] = 1
            (d / "en.tsv").write_text("".join(f"{k}\t{k}\n" for k in keys), encoding="utf-8", newline="\n")
