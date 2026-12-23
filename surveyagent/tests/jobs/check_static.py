"""Checks forms/ against forms_truth.json and cvs/ against cvs_truth.json. Used by check_jobsite.py.

For the forms, each entry of the truth is held up against the page itself:

* the selector finds one control, and the control is of the kind that is stated;
* the label belongs to that control: it is tied to it in the markup, or it is the text right before it;
* `required` is what a visitor is told, by an attribute, a mark, a colour or a sentence on the page;
* the control can be used, or, for a honeypot, cannot be seen;
* no control on the page is left out, and none is listed twice.

For the CVs, each value of the truth is looked up in the file:

* names, texts and dates stand there, and the dates stand near the job or the school they belong to;
* no span of time in the text is left out;
* a Word or PDF file holds the same letters as the text it is a twin of.
"""
import collections
import json
import pathlib
import re
import unicodedata
import zipfile
import zlib
from xml.etree import ElementTree

HERE = pathlib.Path(__file__).resolve().parent


class Wrong(Exception):
    """Carries the list of everything that is wrong."""


KEYS = set("""first_name middle_name last_name full_name preferred_name email email_confirm phone phone_country address address2 postcode city region
country birthdate age gender nationality photo_file linkedin github website current_company current_title years_experience salary_expectation start_date
notice_period work_permit visa_sponsorship relocation remote_preference employment_type drivers_license education_level school field_of_study
graduation_year grade languages skills cv_file letter_file other_file cv_text letter_text summary source referral references message subject company
consent_privacy consent_marketing username password password_confirm national_id bank_account card captcha honeypot search voluntary_disclosure quantity
date question_yesno question_text question_choice other""".split())

# How the pages say that something is required. Most use an asterisk or a word; these have their own way.
MARKS = r"\*|\brequired\b|\bmå (?:fylles ut|krysses av|legges ved)\b|\bmå (?:fyllast ut|kryssast av|leggjast ved)\b|\bpåkrevd\b|\bnaudsynt\b|\bvelg minst\b"
OWN_MARKS = {
    "job08_barnehage.html": r"!",                          # "Alt med ! må vere med"
    "job13_care.html": r"\(M\)",                           # "Rows marked (M) are mandatory"
    "job06_apen.html": r"^E-post|vi må ha et ja her",      # "Vi trenger minst e-posten"
    "allotment.html": r"\S\s+r(?=\s|:|$)",                 # a small raised r
}
ALL_BUT = {                                                # "everything that is not marked optional"
    "conference.html": r"\boptional\b",
    "bilforsikring.html": r"\bfrivillig\b",
    "pet_quote.html": r"\boptional\b|leave all of them empty",
}
RED = {"contact_railway.html": "rgb(204, 0, 0)"}           # "Red lines have to be filled in"
OPTIONAL = r"\(?\b(?:optional|valgfritt|frivillig|ikke obligatorisk)\b"

LOOK = r"""
([entries, marks, allBut, red]) => {
  const CONTROL = 'input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]):not([type=image]),select,textarea,[contenteditable=true],[role=combobox]:not(input):not(select),[role=switch]:not(input)';
  const SKIP = 'script,style,template,datalist,option,optgroup,[role=listbox],title,head';
  const controls = [...document.querySelectorAll(CONTROL)];
  const bare = s => s.replace(/\*/g, ' ').replace(/\s+/g, ' ').trim();
  const holds = (s, words) => { const at = (' ' + s).indexOf(' ' + words); return !!words && at >= 0 && !/^[\p{L}\d]/u.test(s.slice(at + words.length)); };   // whole words
  const kind = el => el.matches('[contenteditable=true]') ? 'richtext' : el.matches('input') ? el.type : el.matches('select,textarea') ? el.tagName.toLowerCase() : el.getAttribute('role');
  const pseudo = el => ['::before', '::after'].map(p => getComputedStyle(el, p).content).filter(c => /^"/.test(c)).join(' ').replace(/"/g, '');

  // What stands between one control and the next, in the order of the page. The words of a <label> that is
  // tied to a control are left out: they belong to that control alone.
  const before = new Map(), colour = new Map();
  let run = '', colours = [];
  const text = (node, out = []) => {
    for (const c of node.childNodes) {
      if (c.nodeType === 3) out.push(c.data);
      else if (c.nodeType === 1 && !c.matches(CONTROL) && !c.matches(SKIP)) { out.push(' '); text(c, out); out.push(' '); }
    }
    return out;
  };
  (function walk(node, tied) {
    for (const c of node.childNodes) {
      if (c.nodeType === 3) { if (!tied) run += c.data; if (c.data.trim()) colours.push([bare(c.data), getComputedStyle(node).color]); }
      else if (c.nodeType === 1) {
        if (c.matches(CONTROL)) { before.set(c, run); colour.set(c, colours); run = ''; colours = []; }
        else if (!c.matches(SKIP)) {
          const own = tied || (c.matches('label') && !!c.control), extra = own ? '' : pseudo(c);
          run += ' ' + (extra && getComputedStyle(c, '::before').content.includes('*') ? '* ' : '');
          walk(c, own);
          run += ' ' + extra + ' ';
        }
      }
    }
  })(document.body, false);

  const say = node => text(node).join('');
  const find = e => [...document.querySelectorAll(e.selector)];
  const members = el => {
    if (el.type !== 'radio' && el.type !== 'checkbox') return [el];
    const stem = el.type === 'checkbox' ? el.name.replace(/\[\w*\]$/, '') : el.name;
    return controls.filter(c => c.type === el.type && c.form === el.form && (c.name === el.name || (el.type === 'checkbox' && el.name !== stem && c.name.replace(/\[\w*\]$/, '') === stem)));
  };
  const owner = new Map();
  entries.forEach((e, i) => { const [el] = find(e); if (el && !owner.has(el)) owner.set(el, i); });
  const groups = entries.map(e => { const [el] = find(e); return el ? members(el).filter(m => m === el || !owner.has(m)) : []; });
  const entryOf = el => groups.findIndex(g => g.includes(el));

  const seen = el => {
    if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && r.right > 0 && r.bottom + scrollY > 0;
  };

  // Where the words of a label are found, seen from the control.
  function places(i, el, words, heading) {
    const found = [], raw = [];
    const add = (how, s) => { if (s && holds(bare(s), words)) { found.push(how); raw.push(s.replace(/\s+/g, ' ').trim()); } };
    const byId = ids => (ids || '').split(/\s+/).filter(Boolean).map(id => document.getElementById(id)).filter(Boolean);
    const whole = groups[i].length > 1;
    if (!whole) for (const l of el.labels || []) add(l.contains(el) ? 'label around it' : 'label for it', say(l) + ' ' + pseudo(l) + ' ' + [...l.querySelectorAll('*')].map(pseudo).join(' '));
    if (!whole) { add('aria-label', el.getAttribute('aria-label')); add('placeholder', el.getAttribute('placeholder')); add('title', el.getAttribute('title')); }
    byId(el.getAttribute('aria-labelledby')).forEach(l => add('aria-labelledby', say(l)));
    if (el.matches('select') && el.options[0] && !el.options[0].value) add('first option', el.options[0].text);
    const box = el.closest('[role=group],[role=radiogroup],fieldset');
    if (box && (whole || heading || !(el.labels || []).length && !el.getAttribute('aria-label'))) {
      byId(box.getAttribute('aria-labelledby')).forEach(l => add('aria-labelledby of the group', say(l)));
      add('aria-label of the group', box.getAttribute('aria-label'));
      const legend = box.matches('fieldset') && box.querySelector(':scope > legend');
      if (legend) add('legend', say(legend) + ' ' + pseudo(legend));
    }
    // The text right before the control. Controls that share the label may stand in between.
    for (let k = controls.indexOf(el), c = el; k >= 0; c = controls[--k]) {
      const j = entryOf(c);
      if (j !== i && j >= 0 && !bare(entries[j].label).startsWith(words)) break;
      const s = before.get(c) || '';
      if (holds(bare(s), words)) {
        const at = s.replace(/\s+/g, ' '), start = at.lastIndexOf(words.split(' ')[0]);
        const lead = at.slice(0, start).match(/\*\s*$/) ? '* ' : '';
        found.push('text before it'); raw.push(lead + at.slice(start));
        const hit = (colour.get(c) || []).findLast(([t]) => t && (words.includes(t) || t.includes(words)));
        if (hit) raw.colour = hit[1];
        break;
      }
    }
    return { found, raw, colour: raw.colour };
  }

  const out = entries.map((e, i) => {
    const hits = find(e), el = hits[0];
    if (!el) return { count: 0 };
    const words = bare(e.label);
    let how = places(i, el, words), part = null;
    if (words && !how.found.length && words.includes(': ')) {
      const cut = words.lastIndexOf(': ');
      part = places(i, el, words.slice(cut + 2));
      how = places(i, el, words.slice(0, cut), true);
      if (!part.found.length || !how.found.length) { how = { found: [], raw: [] }; part = null; }
    }
    // A mark can also stand right behind the label, or in the next cell of the row.
    const row = el.closest('tr,li,p,.x-item,[role=listitem]');
    const tail = row && row.querySelectorAll(CONTROL).length <= groups[i].length ? say(row) : '';
    const group = el.closest('[role=group],[role=radiogroup]');
    const said = how.raw.concat(part ? part.raw : [], tail).join(' | ');
    const attribute = groups[i].some(m => m.required || m.getAttribute('aria-required') === 'true') || !!(group && group.getAttribute('aria-required') === 'true');
    let told = attribute || new RegExp(marks, 'i').test(said);
    if (allBut) told = !new RegExp(allBut, 'i').test(said + ' ' + (el.closest('fieldset') ? say(el.closest('fieldset')) : ''));
    if (red) told = how.colour === red;
    return { count: hits.length, isControl: controls.includes(el), first: groups[i][0] === el, kind: kind(el), how: how.found.concat(part ? part.found.map(p => 'part: ' + p) : []), said, told, attribute,
             seen: seen(el), labelSeen: [...(el.labels || [])].some(seen), size: groups[i].length };
  });
  const left = controls.filter(c => entryOf(c) < 0).map(c => c.outerHTML.slice(0, 120));
  const twice = entries.filter((e, i) => { const [el] = find(e); return el && owner.get(el) !== i; }).map(e => e.selector);
  return { out, left, twice };
}
"""


def try_out(page, entry):
    """Fills the control in the way its kind asks for, and reads it back."""
    control, kind = page.locator(entry["selector"]), entry["kind"]
    values = {"text": "Åse 7", "search": "Åse 7", "textarea": "Åse\n7", "richtext": "Åse 7", "email": "a@b.example", "tel": "+47 68 05 00 00", "url": "https://a.example/", "password": "x7!Åse-lang",
              "number": "2", "range": "7", "date": "2027-06-14", "month": "2027-06"}
    if kind in ("text", "tel") and control.get_attribute("maxlength"):
        values[kind] = "7"
    if kind == "richtext":
        control.fill(values[kind])
        return control.inner_text().strip() == values[kind]
    if kind in values:
        control.fill(values[kind])
        return control.input_value() == values[kind]
    if kind == "select":
        last = control.evaluate("e => e.options[e.options.length - 1].value")
        control.select_option(index=control.evaluate("e => e.options.length - 1"))
        return control.evaluate("e => e.value") == last or control.evaluate("e => e.multiple && e.selectedOptions[0] === e.options[e.options.length - 1]")
    if kind in ("radio", "checkbox"):
        was = control.is_checked()
        target = control if control.evaluate("e => e.checkVisibility({opacityProperty: true}) && e.getBoundingClientRect().width > 1") else control.evaluate_handle("e => e.labels[0]").as_element()
        target.click()
        return control.is_checked() != was or (kind == "radio" and was)
    if kind == "file":
        control.set_input_files({"name": "prøve.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4"})
        return control.evaluate("e => e.files.length") == 1
    if kind == "switch":
        control.click()
        return control.get_attribute("aria-checked") == "true"
    if kind == "combobox":
        control.click()
        option = control.get_by_role("option").last
        words = option.inner_text()
        option.click()
        return words in control.inner_text()
    return False


def check_forms(browser):
    """Raises with a list of what is wrong, or returns a line about what was checked."""
    truth = json.loads((HERE / "forms_truth.json").read_text(encoding="utf-8"))
    files = sorted(p.name for p in (HERE / "forms").glob("*.html"))
    wrong, ways = [], collections.Counter()
    if len(files) != 40 or sorted({e["form"] for e in truth}) != files:
        wrong.append(f"{len(files)} files in forms/, and forms_truth.json is about {len({e['form'] for e in truth})}")
    if sum(name.startswith("job") for name in files) < 20:
        wrong.append("fewer than 20 job applications")
    for e in truth:
        if set(e) != {"form", "selector", "label", "key", "required", "kind"} or e["key"] not in KEYS or not isinstance(e["required"], bool):
            wrong.append(f"not a proper entry: {e}")
    if KEYS - {e["key"] for e in truth}:
        wrong.append(f"no field has the key {', '.join(sorted(KEYS - {e['key'] for e in truth}))}")
    context = browser.new_context(viewport={"width": 1100, "height": 900})
    outside = []
    context.on("request", lambda r: outside.append(r.url) if not r.url.startswith(("file:", "data:")) else None)
    page = context.new_page()
    page.on("pageerror", lambda e: wrong.append(f"{page.url.rsplit('/', 1)[-1]}: script error {e}"))
    page.set_default_timeout(8000)
    try:
        for name in files:
            entries = [e for e in truth if e["form"] == name]
            page.goto((HERE / "forms" / name).as_uri())
            seen = page.evaluate(LOOK, [entries, OWN_MARKS.get(name, MARKS), ALL_BUT.get(name), RED.get(name)])
            for html in seen["left"]:
                wrong.append(f"{name}: not in the truth: {html}")
            for selector in seen["twice"]:
                wrong.append(f"{name}: listed twice: {selector}")
            for e, s in zip(entries, seen["out"]):
                where = f"{name} {e['selector']}"
                if s["count"] != 1 or not s["isControl"]:
                    wrong.append(f"{where}: finds {s['count']} controls")
                    continue
                if s["kind"] != e["kind"]:
                    wrong.append(f"{where}: is {s['kind']}, not {e['kind']}")
                    continue
                if not s["first"]:
                    wrong.append(f"{where}: is not the first of its group")
                if e["key"] == "honeypot":
                    if s["seen"] or e["required"]:
                        wrong.append(f"{where}: a honeypot must be invisible and never required")
                    continue
                if not e["label"] or not s["how"]:
                    wrong.append(f"{where}: the label “{e['label']}” does not belong to it")
                    continue
                ways[s["how"][0]] += 1
                if s["told"] != e["required"] or (s["attribute"] and not e["required"]):
                    wrong.append(f"{where}: required is {e['required']}, the page says: {s['said'][:140]}")
                if e["required"] and re.search(OPTIONAL, s["said"], re.I):
                    wrong.append(f"{where}: required, but the page calls it optional: {s['said'][:140]}")
                if not s["seen"] and not s["labelSeen"]:
                    wrong.append(f"{where}: cannot be seen")
                try:
                    if not try_out(page, e):
                        wrong.append(f"{where}: does not keep what is filled in")
                except Exception as problem:
                    wrong.append(f"{where}: cannot be filled in ({str(problem).splitlines()[0]})")
    finally:
        context.close()
    if outside:
        wrong.append(f"the forms ask for something outside: {outside[0]}")
    if wrong:
        raise Wrong(f"{len(wrong)} faults\n      " + "\n      ".join(wrong[:40]))
    return f"{len(files)} forms, {len(truth)} fields; labels found as " + ", ".join(f"{how} {n}" for how, n in ways.most_common())


# ------------------------------------------------------------------- CVs

MONTHS = {1: "januar|january|jan", 2: "februar|february|feb", 3: "mars|march|mar", 4: "april|apr", 5: "mai|may", 6: "juni|june|jun", 7: "juli|july|jul", 8: "august|aug",
          9: "september|sept|sep", 10: "oktober|october|okt|oct", 11: "november|nov", 12: "desember|december|des|dec"}
TO = r"[^\d\n]{1,12}(?:\d{4} og )?"
TO_NOW = r"\s*(?:to|until|[–—-])?\s*(?:nå|now|d\.d\.|present|to date|today|until now|->|–\n)"
SIDE_BY_SIDE = {"en01_designer.txt": 33}                   # two columns read as one: the second starts here on each line
SHAPE = {"basics": {"name", "label", "email", "phone", "url", "summary", "location", "profiles"}, "location": {"address", "postalCode", "city", "country"},
         "work": {"name", "position", "startDate", "endDate", "summary", "highlights"}, "education": {"institution", "area", "studyType", "startDate", "endDate"},
         "languages": {"language", "fluency"}, "references": {"name", "reference"}, "profiles": {"network", "url"}}


def docx_text(path):
    """The paragraphs of a Word file, those in table cells too, one on each line."""
    w = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    with zipfile.ZipFile(path) as z:
        root = ElementTree.fromstring(z.read("word/document.xml"))
    signs = {w + "tab": "\t", w + "br": "\n"}
    return "\n".join("".join(e.text or "" if e.tag == w + "t" else signs.get(e.tag, "") for run in p.iter(w + "r") for e in run) for p in root.iter(w + "p"))


def pdf_text(path):
    """The text of a PDF printed by Chromium, in the order it is painted. Enough for the files in cvs/, not for any PDF."""
    objects = {int(n): body for n, body in re.findall(rb"(?s)(?<=\n)(\d+) 0 obj\s(.*?)\nendobj", path.read_bytes())}

    def stream(n):
        return zlib.decompressobj().decompress(objects[n].split(b"stream", 1)[1].lstrip(b"\r\n")).decode("latin-1")

    def letters(font):
        table, cmap = {}, stream(int(re.search(rb"/ToUnicode (\d+)", objects[font])[1]))
        for block in re.findall(r"(?s)beginbfchar(.*?)endbfchar", cmap):
            table.update((int(a, 16), bytes.fromhex(b).decode("utf-16-be")) for a, b in re.findall(r"<(\w+)>\s*<(\w+)>", block))
        for block in re.findall(r"(?s)beginbfrange(.*?)endbfrange", cmap):
            for a, b, c in re.findall(r"<(\w+)>\s*<(\w+)>\s*<(\w+)>", block):
                table.update((k, chr(int(c, 16) + k - int(a, 16))) for k in range(int(a, 16), int(b, 16) + 1))
        return table

    def painted(n):
        named = {name.decode(): int(ref) for name, ref in re.findall(rb"/(\w+) (\d+) 0 R", objects[n].split(b"stream", 1)[0])}
        contents = named.get("Contents", n)
        out, font = [], {}
        for name, shown, form, line in re.findall(r"/(\w+) [\d.]+ Tf|<([0-9A-Fa-f]+)>|/(\w+) Do|\b(Tm)\b", stream(contents)):
            if name:
                font = letters(named[name])
            elif shown:
                out += [font.get(int(shown[i:i + 4], 16), "") for i in range(0, len(shown), 4)]
            elif form and b"/Form" in objects[named[form]]:
                out.append(painted(named[form]))
            elif line:
                out.append("\n")
        return "".join(out)

    def pages(n):
        kids = re.search(rb"/Kids \[(.*?)\]", objects[n])
        return [n] if not kids else [p for k in re.findall(rb"(\d+) 0 R", kids[1]) for p in pages(int(k))]
    root = next(n for n, body in objects.items() if b"/Type /Pages" in body and b"/Parent" not in body)
    return "\n".join(painted(n) for n in pages(root))


def plain(text):
    """Letters, digits and a few signs only, so that line breaks, hyphens at the end of a line, ligatures and shouting do not matter."""
    text = re.sub(r"\s*\(a\)\s*", "@", unicodedata.normalize("NFKC", text)).casefold()
    return "".join(c for c in text if c.isalnum() or c in "@&£%+")


def spans(text, start, end):
    """Where the CV says "from start to end", whatever way it writes dates."""
    def written(date):
        year, _, month = date.partition("-")
        return rf"(?:\b(?:{MONTHS[int(month)]})\.? {year}\b|\b{month}[./]{year}\b)" if month else rf"\b{year}\b"
    if not start or start == end:                          # a single year, that is not one end of a longer time
        return [m.start() for m in re.finditer(written(end), text, re.I) if not any(a <= m.start() < b for a, b in all_spans(text))]
    if not end:
        return [m.start() for m in re.finditer(written(start) + TO_NOW + "|" + r"\b(?:siden|since) " + written(start), text, re.I)]
    return [m.start() for m in re.finditer(written(start) + TO + written(end), text, re.I)]


def all_spans(text):
    date = rf"(?:\b(?:{'|'.join(MONTHS.values())})\.? |\b\d\d[./]|\b)(?:19|20)\d\d\b"
    return [m.span() for m in re.finditer(date + "(?:" + TO + date + "|" + TO_NOW + ")|" + r"\b(?:siden|since) (?:[a-z]+ )\d{4}\b", text, re.I)]


def check_cvs():
    """Raises with a list of what is wrong, or returns a line about what was checked."""
    truth = json.loads((HERE / "cvs_truth.json").read_text(encoding="utf-8"))
    files = {p.name: p for p in (HERE / "cvs").iterdir()}
    wrong, values = [], 0
    count = collections.Counter((name[:2], name.rsplit(".", 1)[1]) for name in files)
    if count["no", "txt"] != 8 or count["en", "txt"] != 8 or sum(n for (_, kind), n in count.items() if kind == "docx") != 3 or sum(n for (_, kind), n in count.items() if kind == "pdf") != 3 or len(files) != 22:
        wrong.append(f"not 8 + 8 texts, 3 Word files and 3 PDF files: {dict(count)}")
    if set(files) != set(truth):
        wrong.append(f"cvs/ and cvs_truth.json differ: {', '.join(sorted(set(files) ^ set(truth)))}")
    read = {name: {"txt": lambda p: p.read_bytes().decode("utf-8").replace("\r\n", "\n"), "docx": docx_text, "pdf": pdf_text}[name.rsplit(".", 1)[1]](path) for name, path in files.items()}
    for name, cv in truth.items():
        text = read.get(name, "")

        def shaped(kind, thing):
            if set(thing) != SHAPE[kind]:
                wrong.append(f"{name}: {kind} has the wrong keys: {sorted(set(thing) ^ SHAPE[kind])}")
        if set(cv) - {"references", "extra", "same_as"} != {"basics", "work", "education", "skills", "languages", "certificates"}:
            wrong.append(f"{name}: wrong keys: {', '.join(cv)}")
            continue
        shaped("basics", cv["basics"])
        shaped("location", cv["basics"]["location"])
        for kind in ("work", "education", "languages", "references"):
            for thing in cv.get(kind, []):
                shaped(kind, thing)
        for thing in cv["basics"]["profiles"]:
            shaped("profiles", thing)

        # Every word of the truth stands in the file.
        if name in SIDE_BY_SIDE:
            lines, at = text.split("\n"), SIDE_BY_SIDE[name]
            text = "\n".join([line[:at].rstrip() for line in lines] + [line[at:] for line in lines])
        have = plain(text)
        said = [(k, v) for k, v in cv["basics"].items() if isinstance(v, str)] + list(cv["basics"]["location"].items()) + [("profile", p["url"]) for p in cv["basics"]["profiles"]]
        said += [(k, v) for kind in ("work", "education", "languages") for thing in cv[kind] for k, v in thing.items() if isinstance(v, str) and not k.endswith("Date")]
        said += [("highlight", h) for w in cv["work"] for h in w["highlights"]] + [("skill", s) for s in cv["skills"]] + [("certificate", c) for c in cv["certificates"]]
        said += [("reference", part) for r in cv.get("references", []) for part in [r["name"]] + r["reference"].split(", ")]
        for what, value in said:
            values += bool(value)
            if value != value.strip() or plain(value) not in have or (len(plain(value)) < 4 and value and not re.search(rf"(?<!\w){re.escape(value)}(?!\w)", text)):
                wrong.append(f"{name}: {what} “{value}” is not in the file")
        if not cv["basics"]["name"] or not cv["work"]:
            wrong.append(f"{name}: no name or no work")
        for what, listed in (("skill", cv["skills"]), ("language", [x["language"] for x in cv["languages"]]), ("certificate", cv["certificates"])):
            wrong += [f"{name}: {what} listed twice: {x}" for x, n in collections.Counter(x.casefold() for x in listed).items() if n > 1]

        # So do the dates, and they stand near the job or the school. No span of time in the CV is left out.
        dated, used = cv["work"] + cv["education"] + cv.get("extra", {}).get("not_work", []) + cv.get("extra", {}).get("volunteer", []), collections.Counter()
        for thing in dated:
            title, start, end = next(thing[k] for k in ("position", "area", "studyType", "institution", "text") if thing.get(k)), thing["startDate"], thing["endDate"]
            if not all(re.fullmatch(r"(?:19|20)\d\d(?:-(?:0[1-9]|1[0-2]))?|", d) for d in (start, end)) or (start and end and start[:len(end)] > end[:len(start)]) or not (start or end):
                wrong.append(f"{name}: {title}: dates {start!r} to {end!r}")
                continue
            values += 1
            if name.endswith(".txt"):
                found = spans(text, start, end)
                near = [m.start() for words in (thing.get("name") or thing.get("institution") or thing.get("organization"), title) if words for m in re.finditer(r"\s+".join(map(re.escape, words.split())), text, re.I)]
                if not found or not any(abs(a - b) < 330 for a in found for b in near):
                    wrong.append(f"{name}: {title}: the file does not say {start or '?'} to {end or 'now'} near it")
                used[start, end] += 1
                if used[start, end] > len(found):
                    wrong.append(f"{name}: {title}: {start} to {end} is said {len(found)} times, but used more often")
        long = sum(bool(x["startDate"]) and x["startDate"] != x["endDate"] for x in dated)
        if name.endswith(".txt") and len(all_spans(text)) != long:
            wrong.append(f"{name}: {len(all_spans(text))} spans of time in the file, {long} in the truth: {[text[a:b] for a, b in all_spans(text)]}")

        # A Word or PDF file has the same truth and the same letters as its text.
        if name.endswith(".txt") != ("same_as" not in cv):
            wrong.append(f"{name}: same_as belongs to the Word and PDF files, and to them only")
        elif "same_as" in cv:
            if {k: v for k, v in cv.items() if k != "same_as"} != truth.get(cv["same_as"]):
                wrong.append(f"{name}: the truth differs from that of {cv['same_as']}")
            here, there = collections.Counter(have), collections.Counter(plain(read.get(cv["same_as"], "")))
            if here != there:
                wrong.append(f"{name}: not the same text as {cv['same_as']}: {dict((here - there) + (there - here))}")
    if wrong:
        raise Wrong(f"{len(wrong)} faults\n      " + "\n      ".join(wrong[:40]))
    return f"{count['no', 'txt']} Norwegian and {count['en', 'txt']} English texts, 3 Word files, 3 PDF files; {values} values found in them"
