"""A very small template language for the pages of the practice site.

  {{norsk||english}}     the text in the language of the page
  %%name%%               a value from the context (already HTML)
  %%v:field%%            kept value of a form field, escaped
  %%e:field%%            error message of a field, in the markup of that system
  %%ec:field%%           extra class when the field has an error
  %%ai:field%%           aria-invalid="true" when the field has an error
  %%ch:field=value%%     checked, if that value was sent
  %%se:field=value%%     selected, if that value was sent
  %%opts:field%%         <option> elements of a field
"""
import html
import pathlib
import re

FOLDER = pathlib.Path(__file__).resolve().parent / "templates"
_LANG = re.compile(r"\{\{(.*?)\|\|(.*?)\}\}", re.S)
_MARK = re.compile(r"%%(?:(v|e|ec|ai|ch|se|opts):)?([^%\n]+?)%%")
_cache = {}


def esc(text):
    return html.escape("" if text is None else str(text), quote=True)


def template(name):
    path = FOLDER / name
    stamp = path.stat().st_mtime_ns
    kept = _cache.get(name)
    if not kept or kept[0] != stamp:
        kept = (stamp, path.read_text(encoding="utf-8"))
        _cache[name] = kept
    return kept[1]


def in_language(text, lang):
    """Nynorsk pages use the Bokmål texts of the system, as real systems do."""
    return _LANG.sub(lambda m: m.group(2) if lang == "en" else m.group(1), text)


class FormState:
    """What was sent, what was wrong with it, and how this system shows errors."""

    def __init__(self, fields=(), values=None, errors=None, lang="nb",
                 error_html='<span class="error">{msg}</span>', error_class=" error"):
        self.fields = {f["name"]: f for f in fields}
        self.values = values or {}
        self.errors = errors or {}
        self.lang = "en" if lang == "en" else "nb"
        self.error_html = error_html
        self.error_class = error_class

    def value(self, name):
        got = self.values.get(name, "")
        if isinstance(got, (list, tuple)):
            return got[0] if got else ""
        return got

    def has(self, name, value):
        got = self.values.get(name)
        if isinstance(got, (list, tuple)):
            return value in got
        return got is not None and got == value

    def options(self, name):
        field = self.fields[name]
        out = []
        for opt in field["options"]:
            value, label = opt[0], opt[1] if self.lang == "nb" or len(opt) < 3 else opt[2]
            mark = " selected" if self.has(name, value) else ""
            out.append(f'<option value="{esc(value)}"{mark}>{esc(label)}</option>')
        return "\n".join(out)

    def mark(self, what, arg):
        if what == "v":
            return esc(self.value(arg))
        if what == "e":
            msg = self.errors.get(arg)
            return self.error_html.format(msg=esc(msg), name=esc(arg), id=re.sub(r"\W+", "_", arg)) if msg else ""
        if what == "ec":
            return self.error_class if arg in self.errors else ""
        if what == "ai":
            return 'aria-invalid="true"' if arg in self.errors else ""
        if what in ("ch", "se"):
            name, _, value = arg.rpartition("=")
            return ("checked" if what == "ch" else "selected") if self.has(name, value) else ""
        if what == "opts":
            return self.options(arg)
        raise KeyError(what)


def render(source, lang, context=None, form=None):
    """source is the name of a template file, or template text that holds a '<'."""
    text = source if "<" in source else template(source)
    text = in_language(text, lang)
    context = context or {}
    form = form or FormState(lang=lang)

    def put(match):
        what, arg = match.group(1), match.group(2)
        if what:
            return form.mark(what, arg)
        if arg not in context:
            raise KeyError(f"template value {arg!r} is missing in {source[:40]!r}")
        return str(context[arg])

    return _MARK.sub(put, text)
