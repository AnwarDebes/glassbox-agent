"""Words of the web in many languages -> extension/core/world_words.js

What buttons, fields and answers are called: 'send', 'pay', 'delete', 'first name', 'add to cart' ... in about 70 languages.
Two sources:
  - Chromium's own translations (BSD licence), downloaded into data/xtb: the English text gives the number of a message, and the
    file of every language holds the translation under that number;
  - world_words.txt beside this file, written by hand, for what a browser itself never says (a shop, an application, a cookie box).

python train/make_world.py            uses data/xtb, and downloads what is missing
"""
import concurrent.futures as cf, hashlib, html, json, re, sys, unicodedata, urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
XTB = HERE.parent / "data" / "xtb"
OUT = HERE.parent / "extension" / "core" / "world_words.js"
BASE = "https://raw.githubusercontent.com/chromium/chromium/main/"
FILES = {"c": "components/strings/components_strings_%s.xtb", "g": "chrome/app/resources/generated_resources_%s.xtb", "u": "ui/strings/translations/ui_strings_%s.xtb"}
LANGS = ("af am ar az be bg bn bs ca cs cy da de el es et eu fa fi fil fr gl gu hi hr hu hy id is it iw ja ka kk km kn ko lt lv mk ml mn mr ms "
         "ne nl no pa pl pt-BR pt-PT ro ru si sk sl sq sr sv sw ta te th tr uk ur vi zh-CN zh-TW").split()
SHORT = {"iw": "he", "pt-BR": "pt", "pt-PT": "pt", "zh-CN": "zh", "zh-TW": "zh"}  # two files, one language

# concept: what Chromium calls it in English. Only texts whose translation means the same everywhere are used.
SAYS = {
    "search": "Search|Find", "next": "Next", "continue": "Continue", "back": "Back|Previous", "send": "Send|Submit", "confirm": "Confirm",
    "ok": "OK|Got it|Done", "cancel": "Cancel", "close": "Close|Dismiss", "allow": "Allow", "deny": "Deny|Block|Don't allow|No thanks|Not now",
    "login": "Sign in", "logout": "Sign out", "password": "Password", "username": "Username", "email": "Email", "phone": "Phone|Phone number",
    "address": "Address", "country": "Country", "state": "State", "date": "Date", "buy": "Pay|Pay now", "payment": "Payment",
    "card_number": "Card number", "card_name": "Name on card", "card_date": "Expiration date", "card_code": "Security code|CVC",
    "remove": "Delete|Remove|Discard", "clear": "Clear|Reset", "save": "Save|Save changes", "edit": "Edit|Change", "share": "Share", "forward": "Forward",
    "download": "Download", "upload": "Upload", "browse": "Browse", "menu": "Menu", "more": "More|More options", "settings": "Settings|Options|Preferences",
    "profile": "Profile", "account": "Account", "help": "Help", "about": "About", "privacy": "Privacy", "sort": "Sort|Sort by", "newest": "Newest",
    "play": "Play", "pause": "Pause", "mute": "Mute", "unmute": "Unmute", "show_more": "Show more|Load more|See more|Show all", "show_less": "Show less",
    "required": "Required|Required field", "optional": "Optional", "error": "Error", "retry": "Try again|Retry", "yes": "Yes", "no": "No",
    "today": "Today", "yesterday": "Yesterday", "tomorrow": "Tomorrow", "subject": "Subject", "archive": "Archive", "copy": "Copy", "undo": "Undo",
    "print": "Print", "add": "Add", "create": "Create", "open": "Open", "select": "Select", "select_all": "Select all", "all": "All", "other": "Other",
    "on": "On|Turn on|Enable", "off": "Off|Turn off|Disable", "notifications": "Notifications", "theme": "Theme|Appearance", "dark": "Dark",
    "light": "Light", "refresh": "Refresh|Reload", "loading": "Loading|Loading...", "skip": "Skip", "code": "Verification code", "translate": "Translate",
    "photos": "Photos|Images", "files": "Files", "folder": "Folder", "rename": "Rename", "move": "Move", "hide": "Hide", "expand": "Expand",
    "collapse": "Collapse", "website": "Website", "location": "Location", "time": "Time", "total": "Total", "delivery": "Delivery|Shipping",
    "passport": "Passport", "licence": "Driver's license", "apply": "Apply", "details": "Details", "description": "Description",
}


def number(text):
    return str(int(hashlib.md5(text.encode()).hexdigest()[:16], 16) & 0x7FFFFFFFFFFFFFFF)


def fetch(job):
    lang, kind = job
    p = XTB / f"{kind}_{lang}.xtb"
    if not p.exists() or p.stat().st_size < 5000:
        p.write_bytes(urllib.request.urlopen(BASE + FILES[kind] % lang, timeout=60).read())
    return p


def plain(s):
    s = unicodedata.normalize("NFKC", html.unescape(s)).lower().replace("\u0307", "").replace("\u2019", "'").replace("\u00ad", "")
    s = re.sub(r"\s+", " ", s)
    return re.sub(r"^[^\w+]+|[^\w)]+$", "", s, flags=re.U).strip()


def main():
    XTB.mkdir(parents=True, exist_ok=True)
    with cf.ThreadPoolExecutor(8) as ex:
        list(ex.map(fetch, [(l, k) for l in LANGS for k in FILES]))
    world = {c: {"en": [plain(w) for w in s.split("|")]} for c, s in SAYS.items()}
    browser = set()
    for lang in LANGS:
        text = {}
        for kind in FILES:
            for i, x in re.findall(r'<translation id="(\d+)">(.*?)</translation>', (XTB / f"{kind}_{lang}.xtb").read_text("utf-8"), re.S):
                text.setdefault(i, x)
        for c, s in SAYS.items():
            for w in s.split("|"):
                x = text.get(number(w))
                if x and "<" not in x and len(x) < 40:
                    world[c].setdefault(SHORT.get(lang, lang), []).append(plain(x))
                    browser.add((c, SHORT.get(lang, lang), plain(x)))
    twice = set()
    for line in (HERE / "world_words.txt").read_text("utf-8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        c, rest = line.split("|", 1)
        c = c.strip()
        for part in rest.split(";"):
            if ":" not in part:
                continue
            lang, words = part.split(":", 1)
            words = [plain(w) for w in words.split(",")]
            browser -= {(c, lang.strip(), w) for w in words}
            have = world.setdefault(c, {}).get(lang.strip(), [])
            world[c][lang.strip()] = have + words if (c, lang.strip()) in twice else words + have  # what was written by hand comes first, and of two lines the first
            twice.add((c, lang.strip()))
    n, first = 0, {}
    hand = {(c, l, w) for c in world for l in world[c] for w in world[c][l]} - {(c, l, w) for (c, l, w) in browser}
    for c in world:
        for l in world[c]:
            if world[c][l]:
                first.setdefault((l, world[c][l][0]), c)
    for c in world:
        for l in world[c]:  # a word a browser uses loosely for one thing, and that is the usual word for another, counts only there
            seen = [w for i, w in enumerate(dict.fromkeys(world[c][l])) if w and (i == 0 or (c, l, w) in hand or first.get((l, w), c) == c)]
            world[c][l] = seen
            n += len(seen)
    langs = sorted({l for c in world.values() for l in c}, key=lambda l: (l != "en", l))
    lines = ["// Words of the web in %d languages, made by train/make_world.py: from Chromium's translations (Copyright The Chromium Authors," % len(langs),
             "// BSD licence, see THIRD_PARTY.md) and train/world_words.txt. concept: {language: 'word|word'}; the first word is the usual one.", "const GBX_WORDS = {"]
    for c in world:
        lines.append(json.dumps(c) + ": {" + ", ".join(f"{json.dumps(l)}: {json.dumps('|'.join(world[c][l]), ensure_ascii=False)}" for l in langs if world[c].get(l)) + "},")
    lines.append("};\nglobalThis.GBX_WORDS = GBX_WORDS;\n")
    OUT.write_text("\n".join(lines), "utf-8", newline="\n")
    print(f"{len(world)} concepts, {len(langs)} languages, {n} words, {OUT.stat().st_size // 1024} kB")
    full = [l for l in langs if sum(1 for c in world.values() if c.get(l)) > 0.75 * len(world)]
    print(len(full), "languages with more than three quarters of the concepts:", " ".join(full))
    if "-v" in sys.argv:
        sys.stdout.reconfigure(encoding="utf-8")
        for c in ("send", "buy", "remove", "login", "accept_all", "add_cart", "first_name"):
            print(c, {l: world[c].get(l) for l in ("de", "ja", "ar", "tr", "sw")})


main()
