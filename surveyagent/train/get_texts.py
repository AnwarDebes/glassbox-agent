"""Fetches the open texts the word books are counted from (train/make_lexicon.cjs) into data/.

  data/xtb       Chromium's translations, BSD-3-Clause (make_world.py fetches the languages, this adds en-GB, the English side)
  data/android   strings of Android's own apps, Apache-2.0
  data/massive   the MASSIVE data set 1.1, CC BY 4.0 (about 40 MB packed)

python train/get_texts.py [xtb] [android] [massive]
"""
import base64, concurrent.futures as cf, io, json, re, sys, tarfile, urllib.request
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
CHROMIUM = "https://raw.githubusercontent.com/chromium/chromium/main/"
XTB = {"c": "components/strings/components_strings_en-GB.xtb", "g": "chrome/app/resources/generated_resources_en-GB.xtb", "u": "ui/strings/translations/ui_strings_en-GB.xtb"}
APPS = {"Contacts": "res", "Calendar": "res", "UnifiedEmail": "res", "Email": "res", "Messaging": "res", "DeskClock": "res", "DocumentsUI": "res", "Gallery2": "res", "Music": "res", "Launcher3": "res", "QuickSearchBox": "res", "Camera2": "res"}
# our code of a language: Android's
LANGS = {x: x for x in "af am ar az be bg bn bs ca cs da de el es et eu fa fi fr gl gu hi hr hu hy is it ja ka kk km kn ko ky lo lt lv mk ml mn mr ms my ne nl pa pl pt ro ru si sk sl sq sr sv sw ta te th tr uk ur uz vi zu".split()}
LANGS |= {"en": "", "no": "nb", "he": "iw", "id": "in", "fil": "tl", "zh-CN": "zh-rCN", "zh-TW": "zh-rTW", "pt-PT": "pt-rPT"}


def get(url, plain=True):
    raw = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=60).read()
    return raw if plain else base64.b64decode(raw)


def one(job):
    app, l = job
    p = DATA / "android" / app / f"{l}.xml"
    if p.exists():
        return 0
    try:
        b = get(f"https://android.googlesource.com/platform/packages/apps/{app}/+/refs/heads/main/{APPS[app]}/values{'-' + LANGS[l] if LANGS[l] else ''}/strings.xml?format=TEXT", False)
    except Exception as e:
        return f"{app} {l}: {e}"
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_bytes(b)
    return len(b)


if __name__ == "__main__":
    want = sys.argv[1:] or ["xtb", "android", "massive"]
    if "xtb" in want:
        for k, u in XTB.items():
            p = DATA / "xtb" / f"{k}_en-GB.xtb"
            if not p.exists():
                p.write_bytes(get(CHROMIUM + u))
    if "android" in want:
        with cf.ThreadPoolExecutor(6) as ex:
            r = list(ex.map(one, [(a, l) for a in APPS for l in ["en", *[x for x in LANGS if x != "en"]]]))
        print("android:", sum(x for x in r if isinstance(x, int)) // 1024, "kB,", sum(isinstance(x, str) for x in r), "files missing;", next((x for x in r if isinstance(x, str)), ""))
    if "massive" in want and not (DATA / "massive" / "names.txt").exists():
        b = get("https://amazon-massive-nlu-dataset.s3.amazonaws.com/amazon-massive-dataset-1.1.tar.gz")
        (DATA / "massive").mkdir(parents=True, exist_ok=True)
        with tarfile.open(fileobj=io.BytesIO(b)) as t:
            for m in t:
                if m.name.endswith(".jsonl"):  # only the number of an order and its text
                    rows = (json.loads(x) for x in t.extractfile(m).read().decode("utf-8").splitlines())
                    if m.name.endswith("en-US.jsonl"):  # which English words are names of places, people, songs ... there: they were changed for every country, "new york" is "berlin" in the German orders
                        rows, inside, all_ = list(rows), {}, {}
                        for j in rows:
                            for w in j["utt"].lower().split(): all_[w] = all_.get(w, 0) + 1
                            for kind, text in re.findall(r"\[(\w+) : ([^\]]+)\]", j["annot_utt"]):
                                if re.search(r"place_name|person|artist_name|business_name|song_name|playlist_name|podcast_name|audiobook|radio_name|movie_name|game_name|news_topic|media_type|app_name|transport_name", kind):
                                    for w in text.lower().split(): inside[w] = inside.get(w, 0) + 1
                        (DATA / "massive" / "names.txt").write_text("".join(f"{w}\t{n}\t{all_.get(w, n)}\n" for w, n in sorted(inside.items(), key=lambda x: -x[1])), encoding="utf-8", newline="\n")
                    (DATA / "massive" / (Path(m.name).stem + ".txt")).write_text("".join(f"{j['id']}\t{' '.join(j['utt'].split())}\n" for j in rows), encoding="utf-8", newline="\n")
